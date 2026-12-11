import Foundation

enum NoahInPlacePhase: String, Codable, Hashable {
    case before
    case working
    case entered
    case refused

    var label: String {
        switch self {
        case .before: return "入る前"
        case .working: return "作業中"
        case .entered: return "入りました"
        case .refused: return "入れませんでした"
        }
    }
}

enum NoahInPlaceStateError: Error {
    case invalidTransition
    case invalidProgress
    case missingReason
}

/// Chrome の lib/noah-in-place-state.ts と同じ遷移。処理の結果を受け取った時だけ更新する。
struct NoahInPlaceTool: Codable, Equatable, Hashable, Identifiable {
    let id: String
    let name: String
    let origin: String
    private(set) var state: NoahInPlacePhase = .before
    private(set) var line = ""
    private(set) var done = 0
    private(set) var total: Int?
    private(set) var reason: String?

    var progressLabel: String {
        guard let total else { return "確認中" }
        return "\(done) / \(total)"
    }

    mutating func record(state next: NoahInPlacePhase, line: String, done: Int, total: Int?, reason: String? = nil) throws {
        switch (state, next) {
        case (.before, .working), (.before, .refused), (.working, .working), (.working, .entered), (.working, .refused):
            break
        default:
            throw NoahInPlaceStateError.invalidTransition
        }
        let maxSafeInteger: Int64 = 9_007_199_254_740_991
        guard done >= self.done, Int64(done) <= maxSafeInteger,
              total.map({ $0 >= done && Int64($0) <= maxSafeInteger }) ?? true else {
            throw NoahInPlaceStateError.invalidProgress
        }
        let refusal = next == .refused ? reason?.trimmingCharacters(in: .whitespacesAndNewlines) : nil
        if next == .refused && (refusal ?? "").isEmpty { throw NoahInPlaceStateError.missingReason }
        state = next
        self.line = line
        self.done = done
        self.total = total
        self.reason = refusal
    }
}

/// Live Activity へ渡す表示用の形。URL、録音、文字起こしは含めない。
struct NoahInPlaceLiveState: Codable, Equatable, Hashable {
    struct Row: Codable, Equatable, Hashable, Identifiable {
        let id: String
        let name: String
        let state: NoahInPlacePhase
        let line: String
        let progress: String
    }

    let rows: [Row]
    let hiddenCount: Int
    let openAppForDetails: Bool

    static let byteLimit = 4_096

    static func limited(tools: [NoahInPlaceTool], openAppForDetails: Bool) throws -> NoahInPlaceLiveState {
        let encoder = JSONEncoder()
        var rows = tools.prefix(8).map { tool in
            Row(id: String(tool.id.prefix(64)), name: String(tool.name.prefix(30)), state: tool.state,
                line: String((tool.reason ?? tool.line).prefix(120)), progress: tool.progressLabel)
        }
        while true {
            let result = NoahInPlaceLiveState(rows: rows, hiddenCount: tools.count - rows.count, openAppForDetails: openAppForDetails)
            if try encoder.encode(result).count <= byteLimit { return result }
            // 行を無くした状態では、固定の鍵と個数だけを残す。
            rows.removeLast()
        }
    }
}
