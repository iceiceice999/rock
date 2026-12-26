import SwiftUI

@main
struct EveNoteApp: App {
    var body: some Scene { WindowGroup { NoteView() } }
}

private struct NoteView: View {
    @StateObject private var voice = Dictation()
    @StateObject private var receiver = Cardputer()
    @Environment(\.scenePhase) private var scene
    @FocusState private var editing: Bool

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Label("Eve Note", systemImage: "keyboard")
                    .foregroundStyle(.secondary).font(.headline)
                if let note = receiver.review {
                    review(note)
                } else {
                    editor
                }
            }
            .frame(maxWidth: 520, alignment: .leading)
            .padding(22)
        }
        .scrollDismissesKeyboard(.interactively)
        .tint(Color(red: 0.65, green: 0.27, blue: 0.04))
        .controlSize(.large)
        .privacySensitive()
        .opacity(scene == .active ? 1 : 0)
        .onChange(of: scene) { _, next in
            if next == .inactive && (voice.phase == .listening || voice.phase == .finishing) {
                voice.reset("録音を中止しました。")
            }
            // System permission and passkey sheets briefly make the scene inactive.
            if next == .background {
                receiver.close()
                voice.reset()
                voice.text = ""
            }
        }
    }

    private var editor: some View {
        let note = Note(voice.text)
        let idle = voice.phase == .idle
        return Group {
            Text("どんな係を作る？").font(.title.bold())
            if !receiver.status.isEmpty { Text(receiver.status) }
            VStack(alignment: .leading, spacing: 14) {
                TextField("例　3分後にお茶と通知", text: $voice.text, axis: .vertical)
                    .focused($editing)
                    .lineLimit(3...6)
                    .font(.title3)
                    .disabled(!idle)
                    .autocorrectionDisabled()
                    .textInputAutocapitalization(.never)
                HStack {
                    Text("\(voice.text.unicodeScalars.count) / 48 字")
                        .foregroundStyle(.secondary)
                        .monospacedDigit()
                    Spacer()
                    if idle {
                        Button {
                            editing = false
                            receiver.close()
                            voice.start()
                        } label: {
                            Label("話す", systemImage: "mic")
                        }.buttonStyle(.bordered)
                    } else if voice.phase == .listening {
                        Button("終了") { voice.finish() }.buttonStyle(.borderedProminent)
                    }
                }
            }
            .padding(16)
            .overlay(RoundedRectangle(cornerRadius: 22).stroke(.primary, lineWidth: 1.5))
            if !idle {
                Button("取り消す") { voice.reset() }.frame(minHeight: 44)
            }
            Text(voice.status.isEmpty ? "録音は最長8秒。音声は iPhone 内で文字にします。" : voice.status)
                .font(.callout).foregroundStyle(.secondary)
            if !voice.text.isEmpty && note == nil {
                Text("絵文字や改行を使わず、48字以内の文にしてください。").foregroundStyle(.red)
            }
            Divider()
            Text("本体で H → B → Enter を押して受信を始めます。接続だけでは文は送られません。")
            Button {
                guard let note else { return }
                editing = false
                voice.reset()
                receiver.connect(note)
            } label: {
                Text("本体につなぐ").frame(maxWidth: .infinity)
            }.buttonStyle(.borderedProminent).disabled(!idle || note == nil)
            if voice.text.isEmpty && idle {
                ForEach(Note.examples, id: \.self) { example in
                    Button {
                        receiver.close()
                        voice.reset()
                        voice.text = example
                    } label: {
                        Text(example).frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                    }.foregroundStyle(.primary)
                }
            }
        }
    }

    private func review(_ note: Note) -> some View {
        VStack(alignment: .leading, spacing: 18) {
            Text("本体に送る文").font(.title.bold())
            Text(note.text).font(.title2).fixedSize(horizontal: false, vertical: true)
            Divider()
            Text(receiver.status)
            if receiver.phase == .ready {
                Toggle("本体の6桁を iPhone のペアリング画面に入力しました", isOn: $receiver.enteredCode)
                    .frame(minHeight: 44)
                Button {
                    guard scene == .active else { return }
                    voice.text = ""
                    receiver.sendOnce()
                } label: {
                    Text("文字だけを1回送る").frame(maxWidth: .infinity)
                }.buttonStyle(.borderedProminent).disabled(!receiver.enteredCode)
                Text("保存と実行は本体で確認します。").foregroundStyle(.secondary)
            }
            Button(receiver.phase == .sending ? "送信を中止" : "取り消して編集") {
                receiver.close(receiver.phase == .sending ? "届いた可能性があります。本体を確認してください。" : "")
            }.frame(minHeight: 44)
        }
    }
}
