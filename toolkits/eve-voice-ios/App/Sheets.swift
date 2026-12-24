import SwiftUI

struct InputPicker: View {
    @ObservedObject var recorder: Recorder
    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(recorder.inputs) { input in
                        Button { recorder.choose(input) } label: {
                            HStack(spacing: 12) {
                                Image(systemName: input.builtIn ? "iphone" : "mic.fill")
                                VStack(alignment: .leading, spacing: 3) {
                                    Text(input.name).font(.headline)
                                    Text(input.builtIn ? "iPhone内蔵マイク" : "外部マイク")
                                        .font(.caption).foregroundStyle(.secondary)
                                }
                                Spacer()
                                Image(systemName: "chevron.right")
                            }.frame(minHeight: 48)
                        }
                    }
                } footer: {
                    Text("DJIの受信機をつなぎ、外部マイクを選んでください。USB Audioと表示される場合もあります。選ぶと音声待機が始まります。")
                }
            }
            .navigationTitle("マイクを選ぶ").navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("キャンセル") { recorder.stop() } }
        }
        .presentationDetents([.medium, .large])
    }
}

struct Instructions: View {
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        NavigationStack {
            List {
                Section("1　DJIを接続") {
                    Text("送信機と受信機をペアリングして、対応する受信機をiPhoneに接続します。「マイクを選んで待機」でマイクと音声認識を許可し、外部マイクを選びます。")
                    Text("iPhoneを少し離し、首元のマイクに向かって話して音量の表示が動くか確認します。")
                }
                Section("2　声で操作") {
                    Text("「イブ、メモ開始」と言い、録音中の表示か振動を確認してから話します。「イブ、メモ終了」で保存します。終了の声が音声に入る場合があります。")
                    Text("待機中は画面を閉じてもマイクを使います。合図を聞き逃したときは画面のボタンを使ってください。電池を節約するには「待機を終了」を押します。")
                }
                Section("3　録音を確認") {
                    Text("待機を終了するとメモを再生できます。日付を押すと音声や文字起こしを共有できます。文字起こしは端末内で行い、認識できた部分だけを残します。")
                    Text("会話を録音するときは相手の了解を得てください。ファイルはアプリ内だけに保管され、アプリを削除すると消えます。")
                }
            }.navigationTitle("使い方").navigationBarTitleDisplayMode(.inline)
                .toolbar { Button("閉じる") { dismiss() } }
        }
    }
}

struct NoteDetail: View {
    @ObservedObject var recorder: Recorder
    let note: VoiceNote
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                Section(note.date.formatted(date: .long, time: .standard)) {
                    Button { recorder.play(note) } label: {
                        let active = recorder.playing == note.id
                        Label(active ? "再生停止" : "録音を再生", systemImage: active ? "stop.fill" : "play.fill")
                    }
                    ShareLink(item: note.audio) { Label("音声を共有", systemImage: "square.and.arrow.up") }
                }
                Section("文字起こし") {
                    let words = note.words
                    if words.isEmpty {
                        Text("認識できたテキストはありません。").foregroundStyle(.secondary)
                    } else {
                        Text(words).textSelection(.enabled)
                        ShareLink(item: note.text) { Label("テキストを共有", systemImage: "doc.plaintext") }
                    }
                }
            }.navigationTitle("メモ").navigationBarTitleDisplayMode(.inline)
                .toolbar { Button("閉じる") { dismiss() } }
        }
    }
}
