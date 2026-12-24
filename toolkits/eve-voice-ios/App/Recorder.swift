import AVFoundation
import Speech
import SwiftUI

struct Microphone: Identifiable {
    let id: String
    let name: String
    let builtIn: Bool

    init(_ port: AVAudioSessionPortDescription) {
        id = port.uid
        name = port.portName
        builtIn = port.portType == .builtInMic
    }
}

@MainActor
final class Recorder: NSObject, ObservableObject, AVAudioPlayerDelegate {
    @Published private(set) var state = VoiceState()
    @Published private(set) var inputs: [Microphone] = []
    @Published private(set) var selected: Microphone?
    @Published private(set) var startTime: Date?
    @Published private(set) var levels = Array(repeating: Float.zero, count: 53)
    @Published private(set) var notes: [VoiceNote] = []
    @Published private(set) var playing: URL?
    @Published var error: String?
    @Published var showInputs = false
    @Published var savedMessage: String?
    private let session = AVAudioSession.sharedInstance()
    private var engine: AVAudioEngine?
    private var capture: Capture?
    private var player: AVAudioPlayer?
    private var recognizer: SFSpeechRecognizer?
    private var speechTask: SFSpeechRecognitionTask?
    private var refresh: Task<Void, Never>?
    private var watchdog: Task<Void, Never>?
    private var lastBuffer: TimeInterval = 0
    private var lastSignal: TimeInterval = 0
    private var failures = 0
    private var run = 0

    var receiving: Bool { state.phase == .listening || state.phase == .recording }

    override init() {
        super.init()
        reload()
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(routeChanged), name: AVAudioSession.routeChangeNotification, object: session)
        center.addObserver(self, selector: #selector(interrupted), name: AVAudioSession.interruptionNotification, object: session)
        center.addObserver(self, selector: #selector(reset), name: AVAudioSession.mediaServicesWereResetNotification, object: nil)
    }

    private func reload() {
        do { notes = try VoiceNote.all() }
        catch { self.error = error.localizedDescription }
    }

    func prepare() {
        guard state.phase == .idle else { return }
        stopPlayer()
        state.prepare()
        savedMessage = nil
        run += 1
        let id = run
        Task {
            let microphoneAllowed = await AVAudioApplication.requestRecordPermission()
            guard run == id else { return }
            guard microphoneAllowed else { stop(CaptureError.permission); return }
            let speechAllowed = await withCheckedContinuation { completion in
                SFSpeechRecognizer.requestAuthorization { completion.resume(returning: $0 == .authorized) }
            }
            guard run == id else { return }
            guard speechAllowed else { stop(CaptureError.permission); return }
            guard let japanese = SFSpeechRecognizer(locale: Locale(identifier: "ja-JP")),
                  japanese.supportsOnDeviceRecognition else { stop(CaptureError.language); return }
            do {
                recognizer = japanese
                try session.setCategory(.playAndRecord, mode: .default, options: [.allowBluetooth])
                try session.setAllowHapticsAndSystemSoundsDuringRecording(true)
                try session.setActive(true)
                updateInputs()
                guard !inputs.isEmpty else { throw CaptureError.noInput }
                showInputs = true
            } catch { stop(error) }
        }
    }

    private func updateInputs() {
        inputs = (session.availableInputs ?? []).map(Microphone.init).sorted { !$0.builtIn && $1.builtIn }
    }

    func choose(_ microphone: Microphone) {
        guard state.phase == .preparing, selected == nil,
              let input = session.availableInputs?.first(where: { $0.uid == microphone.id })
        else { stop(CaptureError.noInput); return }
        selected = microphone
        showInputs = false
        let id = run
        Task {
            guard run == id else { return }
            do {
                try session.setPreferredInput(input)
                // Bluetooth and USB route selection may settle after setPreferredInput returns.
                for _ in 0..<20 {
                    try await Task.sleep(for: .milliseconds(100))
                    guard run == id else { return }
                    if session.currentRoute.inputs.first?.uid == microphone.id {
                        try activate(microphone, id: id)
                        return
                    }
                }
                throw CaptureError.noInput
            } catch { if run == id { stop(error) } }
        }
    }

    private func activate(_ microphone: Microphone, id: Int) throws {
        let engine = AVAudioEngine()
        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        let session = self.session
        let pipe = try Capture(format: format, directory: VoiceNote.directory(), routeOK: {
            session.currentRoute.inputs.first?.uid == microphone.id
        }, onLevel: { [weak self] level in
            DispatchQueue.main.async {
                guard let self, self.run == id else { return }
                self.lastBuffer = ProcessInfo.processInfo.systemUptime
                if level > 0.24 { self.lastSignal = self.lastBuffer }
                self.levels = Array(self.levels.dropFirst()) + [level]
            }
        }, onFailure: { [weak self] error in
            DispatchQueue.main.async {
                guard let self, self.run == id else { return }
                self.stop(error)
            }
        })
        capture = pipe
        self.engine = engine
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in pipe.take(buffer) }
        engine.prepare()
        try engine.start()
        state.listen()
        lastBuffer = ProcessInfo.processInfo.systemUptime
        failures = 0
        recognize()
        watchdog = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(1))
                guard let self, !Task.isCancelled, self.run == id else { return }
                if ProcessInfo.processInfo.systemUptime - self.lastBuffer > 4 {
                    self.stop(CaptureError.noAudio)
                    return
                }
            }
        }
    }

    private func recognize() {
        guard receiving, let recognizer, recognizer.supportsOnDeviceRecognition,
              recognizer.isAvailable else { stop(CaptureError.speech); return }
        let id = state.generation
        let request = SFSpeechAudioBufferRecognitionRequest()
        request.requiresOnDeviceRecognition = true
        request.shouldReportPartialResults = true
        request.contextualStrings = VoiceCue.hints
        capture?.recognize(with: request)
        speechTask = recognizer.recognitionTask(with: request) { [weak self] result, error in
            let text = result?.bestTranscription.formattedString
            let final = result?.isFinal == true
            let code = (error as NSError?)?.code
            DispatchQueue.main.async {
                self?.heard(text, final: final, errorCode: code, generation: id)
            }
        }
        // Only replace the recognition request. A long memo keeps one open audio file.
        refresh = Task { [weak self] in
            try? await Task.sleep(for: .seconds(50))
            guard let self, !Task.isCancelled, self.state.generation == id else { return }
            // Prefer a pause between words for rollover, with a fixed upper bound.
            for _ in 0..<25 {
                if ProcessInfo.processInfo.systemUptime - self.lastSignal > 0.75 { break }
                try? await Task.sleep(for: .milliseconds(200))
                guard !Task.isCancelled, self.state.generation == id else { return }
            }
            self.state.rotate()
            self.replaceRequest()
        }
    }

    private func heard(_ text: String?, final: Bool, errorCode: Int?, generation: Int) {
        guard receiving, generation == state.generation else { return }
        if let text, !text.isEmpty {
            failures = 0
            if let action = state.handle(text, generation: generation) {
                switch action {
                case .begin: beginMemo()
                case .save: saveMemo()
                }
                return
            }
        }
        if final || errorCode != nil {
            // No speech during a quiet period is expected.
            if let errorCode, errorCode != 1110 { failures += 1 }
            guard failures < 3 else { stop(CaptureError.speech); return }
            state.rotate()
            replaceRequest()
        }
    }

    private func cancelRequest() {
        refresh?.cancel()
        capture?.recognize(with: nil)
        speechTask?.cancel()
        speechTask = nil
    }

    private func replaceRequest() {
        cancelRequest()
        recognize()
    }

    func beginMemo() {
        guard state.phase == .listening, let capture else { return }
        do {
            try capture.begin()
            state.started()
            startTime = Date()
            savedMessage = nil
            UIImpactFeedbackGenerator(style: .medium).impactOccurred()
            replaceRequest()
        } catch { stop(error) }
    }

    @discardableResult
    private func closeMemo() -> Bool {
        guard state.phase == .recording else { return false }
        defer {
            startTime = nil
            state.saved()
            reload()
        }
        do {
            guard let url = try capture?.finish() else { throw CaptureError.noFrames }
            savedMessage = "録音を保存しました"
            let text = state.transcript.trimmingCharacters(in: .whitespacesAndNewlines)
            if !text.isEmpty {
                try text.write(to: url.deletingPathExtension().appendingPathExtension("txt"),
                               atomically: true, encoding: .utf8)
            }
            return true
        } catch {
            self.error = error.localizedDescription
            return false
        }
    }

    func saveMemo() {
        guard state.phase == .recording else { return }
        let success = closeMemo()
        UINotificationFeedbackGenerator().notificationOccurred(success ? .success : .error)
        replaceRequest()
    }

    func stop(_ reason: Error? = nil) {
        run += 1
        watchdog?.cancel()
        showInputs = false
        engine?.inputNode.removeTap(onBus: 0)
        engine?.stop()
        engine = nil
        cancelRequest()
        capture?.stop()
        closeMemo()
        state.stop()
        capture = nil
        recognizer = nil
        selected = nil
        inputs = []
        levels = Array(repeating: 0, count: levels.count)
        try? session.setActive(false, options: .notifyOthersOnDeactivation)
        if let reason { error = reason.localizedDescription + (error.map { "\n" + $0 } ?? "") }
    }

    @objc private nonisolated func routeChanged(_ notification: Notification) {
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            if self.showInputs { self.updateInputs() }
            if self.receiving, self.session.currentRoute.inputs.first?.uid != self.selected?.id {
                self.stop(CaptureError.changed)
            }
        }
    }

    @objc private nonisolated func interrupted(_ notification: Notification) {
        guard let raw = notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
              AVAudioSession.InterruptionType(rawValue: raw) == .began else { return }
        reset()
    }

    @objc private nonisolated func reset() {
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            self.stopPlayer()
            if self.state.phase != .idle { self.stop(CaptureError.interrupted) }
        }
    }

    func play(_ note: VoiceNote) {
        guard state.phase == .idle else { return }
        let toggleOff = playing == note.audio
        stopPlayer()
        if toggleOff { return }
        do {
            try session.setCategory(.playback)
            try session.setActive(true)
            let newPlayer = try AVAudioPlayer(contentsOf: note.audio)
            newPlayer.delegate = self
            guard newPlayer.play() else { throw CaptureError.noFrames }
            player = newPlayer
            playing = note.audio
        } catch {
            self.error = error.localizedDescription
            try? session.setActive(false, options: .notifyOthersOnDeactivation)
        }
    }

    func stopPlayer() {
        guard player != nil else { return }
        player?.stop()
        player = nil
        playing = nil
        try? session.setActive(false, options: .notifyOthersOnDeactivation)
    }

    nonisolated func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        let id = ObjectIdentifier(player)
        DispatchQueue.main.async { [weak self] in
            guard let active = self?.player, ObjectIdentifier(active) == id else { return }
            self?.stopPlayer()
        }
    }

    func delete(_ note: VoiceNote) {
        if playing == note.audio { stopPlayer() }
        do { try note.remove(); reload(); savedMessage = nil }
        catch { self.error = error.localizedDescription }
    }
}
