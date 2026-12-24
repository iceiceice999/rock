import Foundation

enum VoiceCue: Equatable {
    case start, finish

    static let hints = ["イブ メモ開始", "イブ メモ終了", "イヴ メモ開始", "イヴ メモ終了",
                        "イブ 録音開始", "イブ 録音終了"]

    // Keep word boundaries in the original text. Stripping all punctuation
    // would also turn the last syllables of ドライブ into a wake word.
    private static let wake = #"(?<![ァ-ヿーa-zＡ-Ｚａ-ｚ])(?:イー?[ブヴ]|いー?[ぶゔ]|eve|ｅｖｅ)"#
    private static let gap = #"[\s\p{P}]*"#
    private static let object = "(?:メモ|めも|録音|ロクオン|ろくおん)"
    private static let opening = "(?:開始|カイシ|かいし)"
    private static let closing = "(?:終了|シュウリョウ|しゅうりょう)"
    private static let command = try! NSRegularExpression(
        pattern: "\(wake)\(gap)\(object)\(gap)(?:(\(opening))|\(closing))",
        options: .caseInsensitive)
    private static let incomplete = try! NSRegularExpression(
        pattern: wake + gap + "(?:" + object + gap + ")?$", options: .caseInsensitive)

    static func latest(in text: String) -> (cue: VoiceCue, before: String)? {
        guard let match = command.matches(in: text, range: NSRange(text.startIndex..., in: text)).last,
              let range = Range(match.range, in: text) else { return nil }
        let cue: VoiceCue = match.range(at: 1).location == NSNotFound ? .finish : .start
        return (cue, text[..<range.lowerBound].trimmingCharacters(in: .whitespacesAndNewlines))
    }

    static func unfinished(in text: String) -> String {
        guard let match = incomplete.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)),
              let range = Range(match.range, in: text) else { return "" }
        return String(text[range])
    }
}

struct VoiceState {
    enum Phase { case idle, preparing, listening, recording }
    enum Action: Equatable { case begin, save }
    private(set) var phase = Phase.idle
    private(set) var generation = 0
    private var paragraphs: [String] = []
    private var partial = ""
    // Only an unfinished cue, never an entire waiting conversation, is
    // eligible to cross a speech-request boundary.
    private var tail = ""
    private var tailTime: TimeInterval = 0
    private var carry = ""
    private var expires: TimeInterval = 0
    var transcript: String {
        (paragraphs + [partial]).filter { !$0.isEmpty }.joined(separator: "\n")
    }

    mutating func prepare() {
        guard phase == .idle else { return }
        generation += 1
        phase = .preparing
    }

    mutating func listen() {
        guard phase == .preparing else { return }
        phase = .listening
        rotate()
    }

    mutating func rotate() {
        if phase == .recording, !partial.isEmpty { paragraphs.append(partial) }
        partial = ""
        carry = tail
        expires = tailTime + 3
        tail = ""
        generation += 1
    }

    mutating func handle(_ words: String, generation id: Int,
                         now: TimeInterval = ProcessInfo.processInfo.systemUptime) -> Action? {
        guard id == generation, phase == .listening || phase == .recording else { return nil }
        var match = VoiceCue.latest(in: words)
        if match == nil, !carry.isEmpty, now <= expires,
           let combined = VoiceCue.latest(in: carry + words), combined.before.isEmpty {
            match = combined
            if phase == .recording, combined.cue == .finish,
               let last = paragraphs.last, last.hasSuffix(carry) {
                paragraphs[paragraphs.count - 1] = String(last.dropLast(carry.count))
            }
        }
        tail = VoiceCue.unfinished(in: words)
        tailTime = now
        if phase == .listening { return match?.cue == .start ? .begin : nil }
        if let match, match.cue == .finish {
            partial = match.before
            return .save
        }
        partial = words
        return nil
    }

    private mutating func reset(_ next: Phase) {
        phase = next
        paragraphs = []
        tail = ""
        partial = ""
        rotate()
    }

    mutating func started() {
        if phase == .listening { reset(.recording) }
    }

    mutating func saved() {
        if phase == .recording { reset(.listening) }
    }

    mutating func stop() { reset(.idle) }
}
