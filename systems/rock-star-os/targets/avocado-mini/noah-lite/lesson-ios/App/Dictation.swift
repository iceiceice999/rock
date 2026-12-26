import AVFoundation
import Speech
import Combine

@MainActor
final class Dictation: ObservableObject {
    enum Phase { case idle, requesting, listening, finishing }
    @Published private(set) var phase = Phase.idle
    @Published private(set) var status = ""
    @Published var text = ""

    private let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "ja-JP"))
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var engine: AVAudioEngine?
    private var timeout: Task<Void, Never>?
    private var generation = 0

    func start() {
        guard phase == .idle else { return }
        guard let recognizer, recognizer.supportsOnDeviceRecognition else {
            status = "日本語の端末内認識が使えません。手で入力してください。"
            return
        }
        if AVAudioApplication.shared.recordPermission != .granted ||
           SFSpeechRecognizer.authorizationStatus() != .authorized {
            phase = .requesting
            let token = generation
            Task {
                let mic = await AVAudioApplication.requestRecordPermission()
                guard token == generation else { return }
                let speech = await withCheckedContinuation { continuation in
                    SFSpeechRecognizer.requestAuthorization { continuation.resume(returning: $0) }
                }
                guard token == generation else { return }
                reset(mic && speech == .authorized ? "もう一度「話す」を押してください。" :
                      "音声入力にはマイクと音声認識の許可が必要です。手入力もできます。")
            }
            return
        }
        guard recognizer.isAvailable else { status = "音声認識を使えません。手で入力してください。"; return }
        let session = AVAudioSession.sharedInstance()
        let audio = AVAudioEngine()
        let input = SFSpeechAudioBufferRecognitionRequest()
        input.requiresOnDeviceRecognition = true
        input.shouldReportPartialResults = false
        let token = generation
        do {
            try session.setCategory(.record, mode: .measurement)
            try session.setActive(true)
            let node = audio.inputNode
            let format = node.outputFormat(forBus: 0)
            guard format.sampleRate > 0, format.channelCount > 0 else {
                reset("マイクを利用できません。手で入力してください。")
                return
            }
            request = input
            task = recognizer.recognitionTask(with: input) { [weak self] result, error in
                Task { @MainActor in
                    guard let self, self.generation == token else { return }
                    if let result, result.isFinal {
                        self.text = result.bestTranscription.formattedString
                        self.reset("聞き取った文字を確認・修正してください。")
                    } else if error != nil {
                        self.reset("聞き取れませんでした。再度話すか、手で入力してください。")
                    }
                }
            }
            node.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
                input.append(buffer)
            }
            engine = audio
            try audio.start()
            phase = .listening
            status = "話し終えたら「終了」を押してください。"
            timeout = Task {
                do { try await Task.sleep(for: .seconds(8)) } catch { return }
                finish()
            }
        } catch { reset("マイクを起動できません。手で入力してください。") }
    }

    func finish() {
        guard phase == .listening else { return }
        timeout?.cancel()
        stopAudio()
        phase = .finishing
        status = "iPhone の中で文字にしています"
        timeout = Task {
            do { try await Task.sleep(for: .seconds(5)) } catch { return }
            reset("認識が間に合いませんでした。短く話してください。")
        }
    }

    private func stopAudio() {
        engine?.stop()
        engine?.inputNode.removeTap(onBus: 0)
        engine = nil
        request?.endAudio()
        request = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    func reset(_ message: String = "") {
        generation += 1
        timeout?.cancel()
        timeout = nil
        stopAudio()
        task?.cancel()
        task = nil
        phase = .idle
        status = message
    }
}
