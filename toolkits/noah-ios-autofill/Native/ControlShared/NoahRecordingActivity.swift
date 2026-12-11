import ActivityKit
import Foundation

@available(iOS 16.1, *)
struct NoahRecordingAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        let live: NoahInPlaceLiveState
        let isRecording: Bool
        let line: String
    }

    let startedAt: Date
}
