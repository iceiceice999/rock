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
            Image(systemName: "mic.fill")
                .font(.system(size: 20, weight: .semibold))
                .foregroundStyle(Color.red)
                .frame(width: 34, height: 40)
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
        .configurationDisplayName("Eve（音声）")
        .description("Eveの音声入力を開きます。初回はブラウザで設定してください。")
    }
}
