import Foundation

func rejects(_ action: () throws -> Void) {
    do {
        try action()
        fatalError("Rejected state transition succeeded")
    } catch is NoahInPlaceStateError {
        return
    } catch {
        fatalError("Unexpected error: \(error)")
    }
}

let origin = "https://example.test"
precondition(NoahHoldToSpeakCaptureGate.isCurrent(isHolding: true, currentGeneration: 2, captureGeneration: 2))
precondition(!NoahHoldToSpeakCaptureGate.isCurrent(isHolding: false, currentGeneration: 2, captureGeneration: 2))
precondition(!NoahHoldToSpeakCaptureGate.isCurrent(isHolding: true, currentGeneration: 3, captureGeneration: 2))
var tool = NoahInPlaceTool(id: "tool-1", name: "検索", origin: origin)
precondition(tool.progressLabel == "確認中")
rejects { try tool.record(state: .entered, line: "", done: 0, total: nil) }
try tool.record(state: .working, line: "調べています", done: 1, total: nil)
rejects { try tool.record(state: .before, line: "", done: 0, total: nil) }
rejects { try tool.record(state: .working, line: "", done: 3, total: 2) }
rejects { try tool.record(state: .working, line: "", done: 0, total: 2) }
try tool.record(state: .entered, line: "確認しました", done: 2, total: 2)
precondition(tool.progressLabel == "2 / 2")
rejects { try tool.record(state: .working, line: "", done: 2, total: 2) }

var refusal = NoahInPlaceTool(id: "tool-2", name: "調べる", origin: origin)
rejects { try refusal.record(state: .refused, line: "", done: 0, total: nil) }
try refusal.record(state: .refused, line: "", done: 0, total: nil, reason: "タブが変わりました")
precondition(refusal.reason == "タブが変わりました")

let wide = String(repeating: "運", count: 30)
let tools = try (0..<8).map { index in
    var item = NoahInPlaceTool(id: "tool-\(index)", name: wide, origin: origin)
    try item.record(state: .working, line: String(repeating: "👩🏽‍💻", count: 120), done: 1, total: 2)
    return item
}
let condensed = try NoahInPlaceLiveState.limited(tools: tools, openAppForDetails: true)
let encoded = try JSONEncoder().encode(condensed)
precondition(encoded.count <= 4_096)
precondition(condensed.rows.count + condensed.hiddenCount == 8 && condensed.hiddenCount > 0)
precondition(condensed.openAppForDetails && !String(decoding: encoded, as: UTF8.self).contains("example.test"))
let decoded = try JSONDecoder().decode(NoahInPlaceLiveState.self, from: encoded)
precondition(decoded == condensed)
print("Noah in-place: transitions, progress, refusal and 4 KiB payload passed")

var hold = NoahHoldToSpeakState()
precondition(hold.begin())
precondition(!hold.begin())
precondition(hold.stop(.released))
precondition(hold.lastStopReason == .released)
precondition(!hold.stop(.interrupted))
hold.reset()
precondition(hold.begin())
precondition(hold.stop(.viewLeft))
precondition(hold.lastStopReason == .viewLeft)
hold.reset()
precondition(hold.begin())
precondition(hold.stop(.interrupted))
precondition(hold.lastStopReason == .interrupted)
print("Noah hold-to-speak: release, view exit and interruption all stop passed")
