import AVFoundation
import Combine
import Speech

@MainActor
final class NoahHoldToSpeakModel: NSObject, ObservableObject {
    @Published private(set) var status = "押している間だけ話せます"
    @Published private(set) var isHolding = false
    @Published private(set) var plan: NoahLocalPainPlan?

    private var state = NoahHoldToSpeakState()
    private var generation = 0
    private var transcript = ""
    private let audioEngine = AVAudioEngine()
    private let speechRecognizer = SFSpeechRecognizer(locale: Locale(identifier: "ja-JP"))
    private var recognitionRequest: SFSpeechAudioBufferRecognitionRequest?
    private var recognitionTask: SFSpeechRecognitionTask?
    private var tapInstalled = false
    private let activity = NoahRecordingActivityController()
    private let planner = NoahLocalPainPlanner()
    private var interruptionObserver: NSObjectProtocol?

    override init() {
        super.init()
        interruptionObserver = NotificationCenter.default.addObserver(
            forName: AVAudioSession.interruptionNotification,
            object: AVAudioSession.sharedInstance(),
            queue: .main
        ) { [weak self] note in
            guard let rawType = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
                  AVAudioSession.InterruptionType(rawValue: rawType) == .began else { return }
            Task { @MainActor [weak self] in
                self?.stop(reason: .interrupted)
            }
        }
    }

    deinit {
        if let interruptionObserver {
            NotificationCenter.default.removeObserver(interruptionObserver)
        }
    }

    func begin() {
        guard state.begin() else { return }
        generation += 1
        let currentGeneration = generation
        isHolding = true
        transcript = ""
        plan = nil
        status = "準備しています"
        Task { [weak self] in
            await self?.startCapture(generation: currentGeneration)
        }
    }

    func stop(reason: NoahHoldToSpeakStopReason = .released) {
        generation += 1
        isHolding = false
        guard state.stop(reason) else { return }
        stopAudio()
        activity.finish(reason == .released ? "聞き終わりました" : "録音を停止しました")
        let finishedTranscript = transcript
        transcript = ""
        if !finishedTranscript.isEmpty { plan = planner.plan(finishedTranscript) }
        status = reason == .unavailable ? status : "離しました。端末内で道を整理しました"
    }

    private func startCapture(generation currentGeneration: Int) async {
        guard isCaptureCurrent(currentGeneration), state.phase == .recording else { return }
        let microphoneGranted = await requestMicrophone()
        guard isCaptureCurrent(currentGeneration) else { return }
        guard microphoneGranted else {
            fail("マイクの許可がないため、文字入力を使ってください")
            return
        }
        let speechGranted = await requestSpeech()
        guard isCaptureCurrent(currentGeneration) else { return }
        guard speechGranted else {
            fail("音声認識の許可がないため、文字入力を使ってください")
            return
        }
        guard let speechRecognizer, speechRecognizer.supportsOnDeviceRecognition else {
            fail("この端末では端末内の文字起こしが使えません。文字入力を使ってください")
            return
        }

        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.record, mode: .measurement)
            try session.setActive(true)
            let request = SFSpeechAudioBufferRecognitionRequest()
            request.shouldReportPartialResults = true
            request.requiresOnDeviceRecognition = true
            recognitionRequest = request
            recognitionTask = speechRecognizer.recognitionTask(with: request) { [weak self] result, error in
                let text = result?.bestTranscription.formattedString
                Task { @MainActor [weak self] in
                    guard let self,
                          self.isCaptureCurrent(currentGeneration),
                          self.state.phase == .recording else { return }
                    if let text, !text.isEmpty {
                        self.transcript = text
                        self.status = "聞いています…"
                        self.activity.update("聞いています…")
                    }
                    if error != nil && self.isHolding { self.stop(reason: .interrupted) }
                }
            }
            let input = audioEngine.inputNode
            if tapInstalled {
                input.removeTap(onBus: 0)
                tapInstalled = false
            }
            let format = input.outputFormat(forBus: 0)
            guard format.channelCount > 0, format.sampleRate > 0 else {
                fail("マイク入力を取得できないため、文字入力を使ってください")
                return
            }
            input.installTap(onBus: 0, bufferSize: 1_024, format: format) { [weak request] buffer, _ in
                request?.append(buffer)
            }
            tapInstalled = true
            audioEngine.prepare()
            guard activity.start() else {
                fail("Live Activityを開始できないため、録音しません")
                return
            }
            try audioEngine.start()
            guard isCaptureCurrent(currentGeneration) else {
                stopAudio()
                activity.finish("録音を停止しました")
                return
            }
            status = "押している間だけ聞いています"
        } catch {
            guard isCaptureCurrent(currentGeneration) else { return }
            fail("録音を開始できませんでした。文字入力を使ってください")
        }
    }

    func planTypedText(_ rawText: String) {
        guard !isHolding else {
            status = "話し終わってから文字で整理してください"
            return
        }
        let text = rawText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else {
            status = "文字を入力してください"
            return
        }
        plan = planner.plan(String(text.prefix(1_000)))
        status = "文字から端末内で道を整理しました"
    }

    private func requestMicrophone() async -> Bool {
        await withCheckedContinuation { continuation in
            AVAudioApplication.requestRecordPermission { granted in
                continuation.resume(returning: granted)
            }
        }
    }

    private func requestSpeech() async -> Bool {
        await withCheckedContinuation { continuation in
            SFSpeechRecognizer.requestAuthorization { status in
                continuation.resume(returning: status == .authorized)
            }
        }
    }

    private func fail(_ message: String) {
        status = message
        stop(reason: .unavailable)
    }

    private func isCaptureCurrent(_ captureGeneration: Int) -> Bool {
        NoahHoldToSpeakCaptureGate.isCurrent(
            isHolding: isHolding,
            currentGeneration: generation,
            captureGeneration: captureGeneration
        )
    }

    private func stopAudio() {
        if tapInstalled {
            audioEngine.inputNode.removeTap(onBus: 0)
            tapInstalled = false
        }
        if audioEngine.isRunning { audioEngine.stop() }
        recognitionRequest?.endAudio()
        recognitionRequest = nil
        recognitionTask?.cancel()
        recognitionTask = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
}
