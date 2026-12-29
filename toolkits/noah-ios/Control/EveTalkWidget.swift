import WidgetKit
import SwiftUI

private struct TalkEntry: TimelineEntry {
    let date = Date()
}

private struct TalkProvider: TimelineProvider {
    func placeholder(in context: Context) -> TalkEntry { TalkEntry() }
    func getSnapshot(in context: Context, completion: @escaping (TalkEntry) -> Void) {
        completion(TalkEntry())
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<TalkEntry>) -> Void) {
        completion(Timeline(entries: [TalkEntry()], policy: .never))
    }
}

private struct TalkFace: View {
    @Environment(\.colorScheme) private var scheme
    var body: some View {
        let dark = scheme == .dark
        VStack(spacing: 4) {
            Image("EveMark").resizable().interpolation(.none).scaledToFit()
                .shadow(color: .white.opacity(dark ? 0.22 : 0), radius: 3)
            HStack(spacing: 5) {
                Image(systemName: "mic.fill").foregroundStyle(.red)
                Text("Eveに話す").foregroundStyle(dark ? Color.white : Color.black)
            }
            .font(.system(size: 16, weight: .semibold))
            .lineLimit(1).minimumScaleFactor(0.7)
        }
        .padding(10)
        .containerBackground(for: .widget) { dark ? Color.black : Color.white }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Eveに話す")
        .widgetURL(EveTalkLink.widget)
    }
}

struct EveTalkWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "si.avoado.noah.eve.talk", provider: TalkProvider()) { _ in
            TalkFace()
        }
        .contentMarginsDisabled()
        .supportedFamilies([.systemSmall])
        .configurationDisplayName("Eveに話す")
        .description("Eveの音声入力を開きます。初回はブラウザで設定してください。")
    }
}
