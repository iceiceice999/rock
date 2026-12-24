import SwiftUI

@main
struct EveVoiceApp: App {
    @StateObject private var recorder = Recorder()
    var body: some Scene {
        WindowGroup {
            Home(recorder: recorder)
                .preferredColorScheme(.light)
                .tint(Palette.ink)
        }
    }
}

enum Palette {
    static let paper = Color(red: 0.968, green: 0.966, blue: 0.943)
    static let ink = Color(red: 0.078, green: 0.165, blue: 0.149)
    static let gray = Color(red: 0.33, green: 0.39, blue: 0.36)
    static let mint = Color(red: 0.71, green: 0.94, blue: 0.78)
    static let red = Color(red: 1, green: 0.55, blue: 0.44)
}

struct Home: View {
    @ObservedObject var recorder: Recorder
    @State private var help = false
    @State private var confirm: VoiceNote?
    @State private var detail: VoiceNote?
    @Environment(\.scenePhase) private var scene
    private var phase: VoiceState.Phase { recorder.state.phase }
    private var recording: Bool { phase == .recording }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                HStack(spacing: 9) {
                    Image(systemName: "waveform").font(.title2.bold())
                    Text("Eve").font(.system(.largeTitle, design: .rounded, weight: .bold))
                    Spacer()
                    Button { help = true } label: {
                        Image(systemName: "questionmark.circle").font(.title2)
                            .frame(width: 44, height: 44)
                    }.accessibilityLabel("使い方")
                }

                Deck(recorder: recorder)
                VStack(spacing: 13) {
                    cue("開始", "イブ、メモ開始", phase == .listening)
                    Divider()
                    cue("終了", "イブ、メモ終了", recording)
                }
                .padding(.horizontal, 6)

                VStack(spacing: 10) {
                    controls
                    Text(hint)
                        .font(.footnote)
                        .foregroundStyle(Palette.gray)
                        .multilineTextAlignment(.center)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if recording, !recorder.state.transcript.isEmpty {
                    Text(recorder.state.transcript)
                        .lineLimit(3).truncationMode(.head)
                        .font(.body).accessibilityLabel("文字起こし " + recorder.state.transcript)
                }
                library
            }
            .padding(.horizontal, 22)
            .padding(.vertical, 14)
            .frame(maxWidth: 560)
            .frame(maxWidth: .infinity)
        }
        .foregroundStyle(Palette.ink)
        .background(Palette.paper.ignoresSafeArea())
        .sheet(isPresented: $help) { Instructions() }
        .sheet(isPresented: $recorder.showInputs, onDismiss: {
            if phase == .preparing && recorder.selected == nil { recorder.stop() }
        }) { InputPicker(recorder: recorder) }
        .sheet(item: $detail) { note in
            NoteDetail(recorder: recorder, note: note)
        }
        .confirmationDialog("この音声と文字起こしを削除しますか？", isPresented: Binding(
            get: { confirm != nil }, set: { if !$0 { confirm = nil } }
        ), titleVisibility: .visible, presenting: confirm) { item in
            Button("削除", role: .destructive) { recorder.delete(item) }
            Button("キャンセル", role: .cancel) {}
        }
        .alert("Eve メモ", isPresented: Binding(
            get: { recorder.error != nil }, set: { if !$0 { recorder.error = nil } }
        )) {
            if recorder.error == CaptureError.permission.localizedDescription {
                Button("設定を開く") {
                    if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
                }
            }
            Button("閉じる", role: .cancel) {}
        } message: { Text(recorder.error ?? "") }
        .onChange(of: scene) { _, next in
            if next == .background && phase == .preparing { recorder.stop() }
        }
    }

    private var hint: String {
        switch phase {
        case .idle: return "待機中は合図だけを聞き、録音は端末内に保存します。"
        case .preparing: return "マイクと端末内の日本語認識を確認しています。"
        case .listening: return "マイクはオンです。開始の合図まで音声は保存しません。"
        case .recording: return "終了の合図で保存し、次のメモを待ちます。"
        }
    }

    private func cue(_ title: String, _ words: String, _ active: Bool) -> some View {
        HStack(spacing: 14) {
            Text(title).font(.subheadline.weight(.semibold))
                .foregroundStyle(active ? Palette.ink : Palette.gray)
            Text(words).font(.headline)
            Spacer(minLength: 0)
            if active {
                Image(systemName: "waveform").accessibilityLabel("次の合図")
            }
        }
    }

    @ViewBuilder private var controls: some View {
        switch phase {
        case .idle:
            primary("マイクを選んで待機", icon: "mic.fill") { recorder.prepare() }
        case .preparing:
            primary("準備を取り消す", icon: "xmark") { recorder.stop() }
        case .listening, .recording:
            primary(recording ? "保存して待機に戻る" : "手動で録音を開始",
                    icon: recording ? "stop.fill" : "record.circle") {
                if recording { recorder.saveMemo() } else { recorder.beginMemo() }
            }
            Button { recorder.stop() } label: {
                Label(recording ? "保存してマイクをオフ" : "待機を終了", systemImage: "mic.slash")
                    .font(.subheadline.bold()).frame(maxWidth: .infinity, minHeight: 44)
            }
        }
    }

    private func primary(_ title: String, icon: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Label(title, systemImage: icon).font(.headline)
                .padding(.horizontal, 12).padding(.vertical, 10)
                .frame(maxWidth: .infinity, minHeight: 58)
                .foregroundStyle(Palette.ink)
                .background(recording ? Palette.red : Palette.mint, in: Capsule())
        }.buttonStyle(.plain).accessibilityIdentifier("mainAction")
    }

    private var library: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("保存したメモ").font(.title3.bold())
                Spacer()
                if let message = recorder.savedMessage {
                    Text(message).font(.caption).foregroundStyle(Palette.gray)
                } else if !recorder.notes.isEmpty {
                    Text("\(recorder.notes.count)件").font(.footnote).foregroundStyle(Palette.gray)
                }
            }
            if recorder.notes.isEmpty {
                Label("まだ録音はありません", systemImage: "waveform.badge.plus")
                    .font(.subheadline).foregroundStyle(Palette.gray)
                    .frame(maxWidth: .infinity, minHeight: 72)
                    .background(.white.opacity(0.68), in: RoundedRectangle(cornerRadius: 19))
            } else {
                if phase != .idle { Text("待機を終了すると再生・共有できます。").font(.footnote) }
                ForEach(recorder.notes) { item in
                    HStack(spacing: 6) {
                        Button { recorder.play(item) } label: {
                            Image(systemName: recorder.playing == item.id ? "stop.fill" : "play.fill")
                                .frame(width: 44, height: 44).background(Palette.mint, in: Circle())
                        }.accessibilityLabel(recorder.playing == item.id ? "再生停止" : "再生")
                        Button { detail = item } label: {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(item.date.formatted(date: .abbreviated, time: .standard))
                                    .font(.subheadline.bold())
                                Text("文字起こし・共有").font(.caption).foregroundStyle(Palette.gray)
                            }.frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        }
                        Button { confirm = item } label: {
                            Image(systemName: "trash").frame(width: 44, height: 44)
                        }.accessibilityLabel("削除")
                    }
                    .padding(10).background(.white, in: RoundedRectangle(cornerRadius: 18))
                    .disabled(phase != .idle)
                }
            }
        }
        .padding(.bottom, 24)
    }
}

struct Deck: View {
    @ObservedObject var recorder: Recorder
    private var color: Color { recorder.state.phase == .recording ? Palette.red : Palette.mint }
    private var status: String {
        switch recorder.state.phase {
        case .idle: return "マイクオフ"
        case .preparing: return "準備中"
        case .listening: return "声を待機中"
        case .recording: return "録音中"
        }
    }

    var body: some View {
        VStack(spacing: 16) {
            HStack(spacing: 7) {
                Circle().fill(recorder.receiving ? color : .white.opacity(0.55)).frame(width: 9, height: 9)
                Text(status).font(.subheadline.bold())
                Spacer()
                Image(systemName: "iphone").accessibilityHidden(true)
                Text("端末内").font(.caption.weight(.medium))
            }
            Group {
                if let start = recorder.startTime {
                    Text(start, style: .timer)
                } else {
                    Text(verbatim: "00:00")
                }
            }
            .font(.system(size: 62, weight: .medium, design: .rounded))
            .monospacedDigit().minimumScaleFactor(0.6).lineLimit(1)
            .frame(maxWidth: .infinity).multilineTextAlignment(.center)
            .accessibilityLabel("録音時間")
            Canvas { context, size in
                let step = size.width / CGFloat(recorder.levels.count)
                for (i, value) in recorder.levels.enumerated() {
                    let height = max(3, CGFloat(value) * size.height)
                    let rect = CGRect(x: (CGFloat(i) + 0.25) * step, y: (size.height - height) / 2,
                                      width: step / 2, height: height)
                    context.fill(Path(roundedRect: rect, cornerRadius: step / 4), with: .color(color))
                }
            }
            .frame(height: 44).accessibilityHidden(true)
            Label(recorder.selected?.name ?? "マイク未選択", systemImage: "mic")
                .font(.subheadline).foregroundStyle(.white.opacity(0.87)).lineLimit(2)
        }
        .padding(21).foregroundStyle(.white)
        .background(LinearGradient(colors: [Color(red: 0.12, green: 0.26, blue: 0.22), Palette.ink],
                                   startPoint: .topLeading, endPoint: .bottomTrailing),
                    in: RoundedRectangle(cornerRadius: 30, style: .continuous))
    }
}
