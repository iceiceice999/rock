import AVFoundation
import Speech
import Accelerate

struct VoiceNote: Identifiable, Equatable {
    let audio: URL
    let date: Date
    var id: URL { audio }
    var text: URL { audio.deletingPathExtension().appendingPathExtension("txt") }
    var words: String { (try? String(contentsOf: text, encoding: .utf8)) ?? "" }

    static func directory() throws -> URL {
        let manager = FileManager.default
        let root = try manager.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                   appropriateFor: nil, create: true)
        var directory = root.appendingPathComponent("VoiceNotes", isDirectory: true)
        try manager.createDirectory(at: directory, withIntermediateDirectories: true,
                                    attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication])
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try directory.setResourceValues(values)
        return directory
    }

    static func all() throws -> [VoiceNote] {
        let files = try FileManager.default.contentsOfDirectory(at: directory(),
            includingPropertiesForKeys: [.creationDateKey], options: [.skipsHiddenFiles])
        return files.filter { $0.pathExtension == "m4a" }.map {
            VoiceNote(audio: $0, date: (try? $0.resourceValues(forKeys: [.creationDateKey]).creationDate) ?? .distantPast)
        }.sorted { $0.date > $1.date }
    }

    func remove() throws {
        if FileManager.default.fileExists(atPath: text.path) { try FileManager.default.removeItem(at: text) }
        try FileManager.default.removeItem(at: audio)
    }
}

enum CaptureError: LocalizedError {
    case permission, language, noInput, changed, format, noFrames, speech, interrupted, noAudio
    var errorDescription: String? {
        switch self {
        case .permission: return "「設定」でマイクと音声認識を許可してください。"
        case .language: return "この端末では日本語の端末内音声認識が使えません。iPhoneの言語と音声認識の設定を確認してください。"
        case .noInput: return "DJIの受信機を接続し、マイクを選び直してください。"
        case .changed: return "入力が切り替わったため停止しました。マイクを選び直してください。"
        case .format: return "このマイクの音声形式を読み取れません。受信機の出力設定を確認してください。"
        case .noFrames: return "録音できた音声がありません。もう一度お試しください。"
        case .speech: return "音声認識を続けられませんでした。もう一度待機を開始してください。"
        case .interrupted: return "ほかのアプリや通話によりマイクが中断されました。"
        case .noAudio: return "マイクから音声データが届きません。接続を確認してください。"
        }
    }
}

// Only the selected route's buffers can reach the recognizer and the file.
// All state below is confined to the serial queue, outside the audio callback.
final class Capture {
    private let queue = DispatchQueue(label: "si.avoado.eve.capture", qos: .userInitiated)
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var file: AVAudioFile?
    private var accepting = true
    private var frames: Int64 = 0
    private var lastLevel: TimeInterval = 0
    private let format: AVAudioFormat
    private let directory: URL
    private let routeOK: () -> Bool
    private let onLevel: (Float) -> Void
    private let onFailure: (Error) -> Void

    init(format: AVAudioFormat, directory: URL, routeOK: @escaping () -> Bool,
         onLevel: @escaping (Float) -> Void, onFailure: @escaping (Error) -> Void) throws {
        guard format.commonFormat == .pcmFormatFloat32, !format.isInterleaved, format.channelCount > 0,
              format.sampleRate > 0, let mono = AVAudioFormat(standardFormatWithSampleRate: format.sampleRate, channels: 1)
        else { throw CaptureError.format }
        self.format = mono
        self.directory = directory
        self.routeOK = routeOK
        self.onLevel = onLevel
        self.onFailure = onFailure
    }

    func recognize(with next: SFSpeechAudioBufferRecognitionRequest?) {
        queue.sync { request = next }
    }

    func begin() throws {
        try queue.sync {
            guard accepting, routeOK() else { throw CaptureError.changed }
            guard file == nil else { return }
            let stamp = Date.now.formatted(.iso8601).replacingOccurrences(of: ":", with: "-")
            let url = directory.appendingPathComponent("Eve-\(stamp)-\(UUID().uuidString.prefix(6)).m4a")
            let settings: [String: Any] = [
                AVFormatIDKey: kAudioFormatMPEG4AAC,
                AVSampleRateKey: format.sampleRate,
                AVNumberOfChannelsKey: 1,
                AVEncoderBitRateKey: min(128000, Int(format.sampleRate) * 3)
            ]
            file = try AVAudioFile(forWriting: url, settings: settings, commonFormat: .pcmFormatFloat32, interleaved: false)
            frames = 0
        }
    }

    func finish() throws -> URL? {
        try queue.sync {
            guard let url = file?.url else { return nil }
            file = nil // Release the encoder and finalize the m4a container before sharing.
            guard frames > 0 else {
                try FileManager.default.removeItem(at: url)
                throw CaptureError.noFrames
            }
            return url
        }
    }

    func stop() {
        queue.sync {
            accepting = false
            request = nil
        }
    }

    // Use the loudest channel for mono so a split DJI receiver also works
    // when the transmitter is assigned to the right channel only.
    func take(_ input: AVAudioPCMBuffer) {
        let count = input.frameLength
        guard count > 0 else { return }
        guard input.format.sampleRate == format.sampleRate, !input.format.isInterleaved,
              let sources = input.floatChannelData, input.format.channelCount > 0,
              let mono = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: count),
              let target = mono.floatChannelData?[0] else {
            queue.async { self.fail(CaptureError.format) }
            return
        }
        mono.frameLength = count
        var peak: Float = 0
        var channel = 0
        for index in 0..<Int(input.format.channelCount) {
            var rms: Float = 0
            vDSP_rmsqv(sources[index], 1, &rms, vDSP_Length(count))
            if rms > peak { peak = rms; channel = index }
        }
        target.update(from: sources[channel], count: Int(count))
        let level = max(0, min(1, (20 * log10(max(peak, 0.00001)) + 55) / 55))
        queue.async {
            guard self.accepting else { return }
            guard self.routeOK() else { self.fail(CaptureError.changed); return }
            do {
                if let file = self.file {
                    try file.write(from: mono)
                    self.frames += Int64(count)
                }
                self.request?.append(mono)
                let now = ProcessInfo.processInfo.systemUptime
                if now - self.lastLevel >= 0.065 {
                    self.lastLevel = now
                    self.onLevel(level)
                }
            } catch { self.fail(error) }
        }
    }

    private func fail(_ error: Error) {
        guard accepting else { return }
        accepting = false
        onFailure(error)
    }
}
