import Foundation

enum NoahHoldToSpeakPhase: String, Codable {
    case idle
    case recording
    case stopped
}

enum NoahHoldToSpeakStopReason: String, Codable {
    case released
    case viewLeft
    case interrupted
    case unavailable
}

/// Async permission and recognition callbacks may outlive the press that
/// started them. Only the still-held, matching press may touch capture state.
enum NoahHoldToSpeakCaptureGate {
    static func isCurrent(isHolding: Bool, currentGeneration: Int, captureGeneration: Int) -> Bool {
        isHolding && currentGeneration == captureGeneration
    }
}

/// 押下・離上・離脱・割込みを同じ停止経路へ通すための純粋な状態。
struct NoahHoldToSpeakState: Codable, Equatable {
    private(set) var phase: NoahHoldToSpeakPhase = .idle
    private(set) var lastStopReason: NoahHoldToSpeakStopReason?

    mutating func begin() -> Bool {
        guard phase != .recording else { return false }
        phase = .recording
        lastStopReason = nil
        return true
    }

    mutating func stop(_ reason: NoahHoldToSpeakStopReason) -> Bool {
        guard phase == .recording else { return false }
        phase = .stopped
        lastStopReason = reason
        return true
    }

    mutating func reset() {
        phase = .idle
        lastStopReason = nil
    }
}
