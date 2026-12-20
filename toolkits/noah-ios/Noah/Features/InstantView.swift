import SwiftUI
import UIKit

struct InstantView: View {
    let id: String
    private let request: String

    init(id: String, request: String = "") {
        self.id = id
        self.request = request
    }

    var body: some View {
        if let example = InstantExample.catalog[id] {
            InstantWorkspace(tool: id, example: example, initial: request)
                .id(id)
        } else {
            ContentUnavailableView("Agentが見つかりません", systemImage: "questionmark.circle")
        }
    }
}

private struct InstantWorkspace: View {
    let tool: String
    let example: InstantExample
    let initial: String

    @State private var input = ""
    @State private var result: InstantResult?
    @State private var revision = 0
    @State private var loaded = false
    @FocusState private var editing: Bool

    private var prompt: String {
        switch tool {
        case "pick": return "候補を読点で区切って、2〜6個入力します。"
        case "list": return "やることを読点か改行で区切って入力します。"
        case "split": return "合計金額と人数を入力します。"
        case "days": return "日付、曜日、行事から日数を数えます。"
        case "menu": return "1〜7日分の献立と買い物リストを作ります。「魚なし」「時短」も指定できます。"
        case "snack": return "今の時間や季節、気分から3つ選びます。"
        case "letter": return "宛名と用件から、2通りの下書きを作ります。送信はしません。"
        case "pack": return "泊数や行き先に合わせて持ち物をまとめます。"
        case "cards": return "単語と意味の間に空白を入れ、読点か改行で区切ります。"
        default: return "時間・分・秒を組み合わせて、24時間まで設定できます。"
        }
    }

    private var action: String {
        switch tool {
        case "pick": return "ひとつ選ぶ"
        case "list", "pack": return "リストを作る"
        case "split": return "計算する"
        case "days": return "日数を数える"
        case "menu": return "献立を作る"
        case "snack": return "候補を見る"
        case "letter": return "下書きを作る"
        case "cards": return "カードを作る"
        default: return "時間を設定する"
        }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                if tool != "breath" && tool != "clean" {
                    composer
                }
                switch result {
                case let .ask(question):
                    Label(question, systemImage: "questionmark.bubble")
                        .foregroundStyle(.orange)
                        .instantPanel()
                case let .answer(blocks):
                    InstantOutput(blocks: blocks)
                        .id(revision)
                case nil:
                    EmptyView()
                }
                Label("このiPhoneで処理します。入力と結果は画面を閉じると消えます。", systemImage: "iphone")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            .frame(maxWidth: 600, alignment: .leading)
            .padding(18)
            .frame(maxWidth: .infinity)
        }
        .background(Color(red: 9/255, green: 10/255, blue: 13/255).ignoresSafeArea())
        .scrollDismissesKeyboard(.interactively)
        .toolbar {
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button("完了") { editing = false }
            }
        }
        .onAppear {
            guard !loaded else { return }
            loaded = true
            input = initial
            if !initial.isEmpty || example.automatic { run(announce: false) }
        }
    }

    private var composer: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(prompt).font(.headline).fixedSize(horizontal: false, vertical: true)
            TextField("例　" + example.text, text: Binding(
                get: { input },
                set: { input = $0; result = nil }
            ), axis: .vertical)
            .lineLimit(2...6)
            .focused($editing)
            .autocorrectionDisabled()
            .textInputAutocapitalization(.never)
            .accessibilityLabel(prompt)
            .instantPanel()
            .overlay {
                if editing {
                    RoundedRectangle(cornerRadius: 18)
                        .stroke(.tint, lineWidth: 1)
                }
            }
            if input.isEmpty {
                Button {
                    input = example.text
                    result = nil
                    editing = false
                } label: {
                    Label("入力例を使う", systemImage: "square.and.pencil")
                        .frame(minHeight: 44)
                }.accessibilityIdentifier("instant-example")
            } else {
                Button {
                    input = ""
                    result = nil
                } label: {
                    Label("入力と結果を消す", systemImage: "xmark.circle")
                        .frame(minHeight: 44)
                }
            }
            Button {
                run(announce: true)
            } label: {
                Text(action)
                    .font(.headline)
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .foregroundStyle(.black)
            }
            .buttonStyle(.borderedProminent)
            .disabled(input.instantTrimmed.isEmpty && !example.automatic)
            .accessibilityIdentifier("instant-run")
        }
    }

    private func run(announce: Bool) {
        editing = false
        revision += 1
        let response = InstantEngine().run(tool, input)
        result = response
        guard announce else { return }
        let message: String
        switch response {
        case let .ask(question): message = question
        case let .answer(blocks):
            if case let .headline(title, detail)? = blocks.first {
                message = title + "、" + detail
            } else { message = "下に結果が表示されました。" }
        }
        UIAccessibility.post(notification: .announcement, argument: message)
    }
}

private struct InstantOutput: View {
    let blocks: [InstantBlock]

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            ForEach(blocks.indices, id: \.self) { index in
                blockView(blocks[index])
            }
            if !blocks.contains(where: { if case .draft = $0 { return true }; return false }) {
                let output = blocks.map(\.plainText).filter { !$0.isEmpty }.joined(separator: "\n\n")
                if !output.isEmpty { InstantCopy(value: output, label: "結果をコピー") }
            }
        }
    }

    @ViewBuilder
    private func blockView(_ block: InstantBlock) -> some View {
        switch block {
        case let .headline(title, detail):
            VStack(alignment: .leading, spacing: 7) {
                Text(detail).font(.subheadline).foregroundStyle(.secondary)
                Text(title)
                    .accessibilityIdentifier("instant-result")
                    .font(.system(.title, design: .rounded, weight: .bold))
                    .foregroundStyle(.tint)
                    .textSelection(.enabled)
            }
            .instantPanel()
        case let .note(text):
            Text(text).font(.callout).foregroundStyle(.secondary).textSelection(.enabled)
        case let .rows(title, items, check):
            InstantRows(title: title, items: items, check: check)
                .instantPanel()
        case let .draft(title, text):
            VStack(alignment: .leading, spacing: 10) {
                Text(title).font(.headline).accessibilityAddTraits(.isHeader)
                Text(text).lineSpacing(4).textSelection(.enabled)
                InstantCopy(value: text, label: "この下書きをコピー")
            }
            .instantPanel()
        case let .cards(cards): InstantDeck(cards: cards)
        case let .clock(seconds, breathing):
            InstantClock(seconds: seconds, breathing: breathing)
                .instantPanel()
        }
    }
}

private struct InstantRows: View {
    let title: String
    let items: [String]
    let check: Bool
    @State private var checked = Set<Int>()

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title).font(.headline).foregroundStyle(.tint).accessibilityAddTraits(.isHeader)
            if check {
                ProgressView(value: Double(checked.count), total: Double(items.count)) {
                    Text("\(checked.count) / \(items.count) 完了").font(.caption)
                }
            }
            ForEach(items.indices, id: \.self) { index in
                if check {
                    let done = checked.contains(index)
                    Button {
                        if done { checked.remove(index) } else { checked.insert(index) }
                    } label: {
                        HStack {
                            Image(systemName: done ? "checkmark.circle.fill" : "circle")
                                .foregroundStyle(.tint)
                                .accessibilityHidden(true)
                            Text(items[index])
                                .strikethrough(done)
                                .multilineTextAlignment(.leading)
                        }
                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityValue(done ? "完了" : "未完了")
                } else {
                    Text(items[index]).textSelection(.enabled)
                }
            }
        }
        .sensoryFeedback(.selection, trigger: checked)
    }
}

private struct InstantDeck: View {
    let cards: [InstantCard]
    @State private var index = 0
    @State private var back = false

    var body: some View {
        VStack(spacing: 10) {
            Text("\(index + 1) / \(cards.count) 枚目").font(.subheadline)
            Button {
                back.toggle()
            } label: {
                VStack(spacing: 18) {
                    Text(back ? "うら" : "おもて").font(.caption.bold())
                    Text(back ? cards[index].back : cards[index].front)
                        .font(.system(.title, design: .rounded, weight: .bold))
                        .fixedSize(horizontal: false, vertical: true)
                    Label("めくる", systemImage: "arrow.triangle.2.circlepath")
                        .font(.footnote)
                }
                .padding()
                .frame(maxWidth: .infinity, minHeight: 180)
                .background(back ? Color.mint.opacity(0.18) : Color.white.opacity(0.08),
                            in: RoundedRectangle(cornerRadius: 18))
            }
            .buttonStyle(.plain)
            .sensoryFeedback(.selection, trigger: back)
            HStack {
                Button {
                    index = max(0, index - 1)
                    back = false
                } label: { Text("前へ").frame(maxWidth: .infinity, minHeight: 44) }
                .disabled(index == 0)
                Button {
                    index = (index + 1) % cards.count
                    back = false
                } label: {
                    Text(index == cards.count - 1 ? "最初に戻る" : "次へ")
                        .frame(maxWidth: .infinity, minHeight: 44)
                }
            }
            .buttonStyle(.bordered)
        }
    }
}

private struct InstantCopy: View {
    let value: String
    let label: String
    @State private var copied = false

    var body: some View {
        Button {
            UIPasteboard.general.setItems([["public.utf8-plain-text": value]], options: [.localOnly: true])
            copied = true
        } label: {
            Label(copied ? "コピーしました" : label, systemImage: copied ? "checkmark" : "doc.on.doc")
                .frame(minHeight: 44)
        }
        .task(id: copied) {
            guard copied else { return }
            do { try await Task.sleep(for: .seconds(2)) } catch { return }
            copied = false
        }
    }
}

private extension View {
    func instantPanel() -> some View {
        padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.white.opacity(0.065), in: RoundedRectangle(cornerRadius: 18))
    }
}
