import ActivityKit
import Foundation

@MainActor
final class NoahRecordingActivityController {
    private var activity: Activity<NoahRecordingAttributes>?

    @discardableResult
    func start() -> Bool {
        guard activity == nil,
              ActivityAuthorizationInfo().areActivitiesEnabled else { return false }
        do {
            let attributes = NoahRecordingAttributes(startedAt: Date())
            let content = ActivityContent(
                state: contentState(isRecording: true, line: "聞いています"),
                staleDate: nil
            )
            activity = try Activity.request(attributes: attributes, content: content, pushType: nil)
            return true
        } catch {
            return false
        }
    }

    func update(_ line: String) {
        guard let activity else { return }
        let content = ActivityContent(
            state: contentState(isRecording: true, line: line),
            staleDate: nil
        )
        Task { await activity.update(content) }
    }

    func finish(_ line: String) {
        guard let activity else { return }
        self.activity = nil
        let content = ActivityContent(
            state: contentState(isRecording: false, line: line),
            staleDate: nil
        )
        Task { await activity.end(content, dismissalPolicy: .immediate) }
    }

    private func contentState(isRecording: Bool, line: String) -> NoahRecordingAttributes.ContentState {
        var tool = NoahInPlaceTool(id: "noah", name: "Noah", origin: "iphone")
        try? tool.record(state: .working, line: line, done: 0, total: nil)
        let live = (try? NoahInPlaceLiveState.limited(tools: [tool], openAppForDetails: true))
            ?? NoahInPlaceLiveState(rows: [], hiddenCount: 0, openAppForDetails: true)
        return NoahRecordingAttributes.ContentState(live: live, isRecording: isRecording, line: line)
    }
}
