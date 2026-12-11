import ActivityKit
import SwiftUI
import WidgetKit

@available(iOS 18.0, *)
struct NoahControlWidget: ControlWidget {
    static let kind = "si.avoado.noah.autofill.control"

    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: Self.kind) {
            ControlWidgetButton(action: NoahOpenSpeakIntent()) {
                Label("押して話す", systemImage: "mic")
            } actionLabel: { isActive in
                Text(isActive ? "Noahを開いています" : "押して話す")
            }
        }
        .displayName("Noah")
        .description("Noahを開き、アプリ内で押している間だけ話します")
    }
}

@available(iOS 16.1, *)
struct NoahRecordingLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: NoahRecordingAttributes.self) { context in
            VStack(alignment: .leading, spacing: 8) {
                Text("Noah")
                    .font(.headline)
                Text(context.state.line)
                    .font(.body)
                ForEach(context.state.live.rows) { row in
                    HStack(alignment: .firstTextBaseline) {
                        Label(row.name, systemImage: row.state == .working ? "ellipsis.circle" : "circle")
                        Spacer()
                        Text(row.progress)
                            .font(.caption)
                    }
                    Text("\(row.state.label) — \(row.line)")
                        .font(.caption)
                }
                if context.state.live.hiddenCount > 0 {
                    Text("ほか \(context.state.live.hiddenCount) 件")
                        .font(.caption)
                }
                if context.state.live.openAppForDetails {
                    Text("詳しくはNoahのアプリで確認")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
            .padding()
            .activityBackgroundTint(.orange.opacity(0.16))
            .activitySystemActionForegroundColor(.orange)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Label("Noah", systemImage: "mic")
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text(context.state.isRecording ? "録音中" : "停止")
                }
                DynamicIslandExpandedRegion(.bottom) {
                    if let row = context.state.live.rows.first {
                        Text("\(row.name) · \(row.progress)")
                    } else {
                        Text(context.state.line)
                    }
                }
            } compactLeading: {
                Image(systemName: "mic")
            } compactTrailing: {
                Text(context.state.isRecording ? "録音" : "停止")
            } minimal: {
                Image(systemName: "mic")
            }
        }
    }
}

@available(iOS 18.0, *)
@main
struct NoahControlBundle: WidgetBundle {
    var body: some Widget {
        NoahControlWidget()
        NoahRecordingLiveActivity()
    }
}
