import SwiftUI

@main
struct NoahAutoFillApp: App {
    var body: some Scene {
        WindowGroup { SetupView() }
    }
}

private struct SetupView: View {
    @Environment(\.scenePhase) private var phase
    @State private var connected = false
    @State private var error: String?
    @State private var typedPain = ""
    @State private var sharedItems = NoahShareInbox.read()
    @State private var inboxKeySaved = NoahInboxKey.read() != nil
    @State private var typedInboxKey = ""
    @State private var inboxMessage: String?
    @State private var sendingShares = false
    @StateObject private var speaker = NoahHoldToSpeakModel()

    var body: some View {
        NavigationStack {
            List {
                Section("相棒との連携") {
                    Text(connected ? "このiPhoneで連携中" : "Safariで相棒とつなぐ")
                        .font(.headline)
                    Text("設定の「アプリ › Safari › 機能拡張」でNöahをオンにします。Safariで相棒を開き、ページメニューの「Nöah」で中央のロゴを押してください。もう一度押すと連携を解除します。")
                    Link(destination: CompanionAccess.companionURL) {
                        Text("Noahで相棒を開く")
                            .frame(minHeight: 44)
                    }
                }
                Section("使い方") {
                    Text("Safariでは登録フォームを開き、ページメニューのNöahから「Noahで入れる」を選びます。")
                    Text("他のアプリでは、設定の「一般 › 自動入力とパスワード」でNöahを有効にします。登録欄を長押しし、「自動入力」からNöahを選んで1項目を入力します。")
                }
                Section("押して話す") {
                    Text("下の場所を押している間だけマイクを使います。離す・画面を離れる・割り込みで必ず停止します。録音は残さず、文字起こしは端末内だけで行います。")
                        .font(.footnote)
                    Text(speaker.status)
                        .foregroundStyle(.secondary)
                    Text("押している間だけ話す")
                        .frame(maxWidth: .infinity, minHeight: 64)
                        .background(.orange.opacity(0.18), in: RoundedRectangle(cornerRadius: 16))
                        .contentShape(RoundedRectangle(cornerRadius: 16))
                        .accessibilityLabel("押している間だけ話す")
                        .gesture(
                            DragGesture(minimumDistance: 0)
                                .onChanged { _ in speaker.begin() }
                                .onEnded { _ in speaker.stop(reason: .released) }
                        )
                    TextField("文字で困りごとを入力", text: $typedPain, axis: .vertical)
                        .lineLimit(3...8)
                        .textFieldStyle(.roundedBorder)
                        .accessibilityLabel("文字で困りごとを入力")
                    Button("文字で整理する") {
                        speaker.planTypedText(typedPain)
                        typedPain = ""
                    }
                    .frame(maxWidth: .infinity, minHeight: 44)
                    if let question = speaker.plan?.question {
                        Text(question.text).font(.headline)
                        ForEach(Array(question.options.enumerated()), id: \.offset) { _, option in
                            Text("・\(option.label)")
                        }
                    } else if let verdictLine = speaker.plan?.verdictLine {
                        Text(verdictLine)
                    } else if speaker.plan?.declined == true {
                        Text("近い道を選ばなかったため、Eveに作ってもらう候補です。")
                    }
                }
                inboxKeySection
                sharedItemsSection
                if connected {
                    Section {
                        Button("このiPhoneの連携を解除", role: .destructive) {
                            do {
                                try CompanionAccess.disconnect()
                                connected = false
                                error = nil
                            } catch {
                                self.error = "連携を解除できませんでした。"
                            }
                        }
                        .frame(minHeight: 44)
                        if let error { Text(error).foregroundStyle(.secondary) }
                    }
                }
            }
            .navigationTitle("Nöah")
            .tint(Color(red: 0.63, green: 0.26, blue: 0.03))
            .onAppear {
                refresh()
                resendShares()
            }
            .onChange(of: phase) { _, next in
                if next == .active {
                    refresh()
                    resendShares()
                } else {
                    speaker.stop(reason: .viewLeft)
                }
            }
            .onDisappear { speaker.stop(reason: .viewLeft) }
        }
    }

    private var inboxKeySection: some View {
        Section("共有から受け取り箱へ") {
            if inboxKeySaved {
                Text("共有メニューでNöahを選ぶと、受け取り箱に入ります。電波が無い時は端末に残し、このアプリを開いた時に送り直します。")
                    .font(.footnote)
                Button("このiPhoneから鍵を消す", role: .destructive) {
                    inboxMessage = NoahInboxKey.remove() ? nil : "鍵を消せませんでした。"
                    refreshShares()
                }
                .frame(minHeight: 44)
            } else {
                Text("受け取り箱で作った鍵を入れると、共有メニューから直接入ります。この鍵でできるのは、受け取り箱に入れる事だけです。")
                    .font(.footnote)
                SecureField("受け取り箱の鍵", text: $typedInboxKey)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                Button("鍵を入れる") {
                    let saved = NoahInboxKey.save(typedInboxKey.trimmingCharacters(in: .whitespacesAndNewlines))
                    if saved { typedInboxKey = "" }
                    inboxMessage = saved ? nil : "鍵を確認してください。"
                    refreshShares()
                }
                .frame(minHeight: 44)
            }
            if let inboxMessage { Text(inboxMessage).foregroundStyle(.secondary) }
            Link(destination: NoahInboxHandoff.inboxURL) {
                Label("受け取り箱を開く", systemImage: "tray")
                    .frame(minHeight: 44)
            }
        }
    }

    @ViewBuilder
    private var sharedItemsSection: some View {
        if !sharedItems.isEmpty {
            Section("共有から受けた物") {
                ForEach(sharedItems) { item in
                    VStack(alignment: .leading, spacing: 10) {
                        if let url = URL(string: item.url) {
                            Link(destination: url) {
                                VStack(alignment: .leading) {
                                    Text(item.title)
                                    Text(item.url).font(.caption).foregroundStyle(.secondary)
                                }
                            }
                        } else {
                            Text(item.title)
                        }
                        if let text = item.text { Text(text).font(.caption).lineLimit(2) }
                        if item.imageType != nil { Label("画像つき", systemImage: "photo").font(.caption) }
                        if let problem = item.problem {
                            Text(problem).font(.caption).foregroundStyle(.secondary)
                        }
                        if inboxKeySaved {
                            Button("受け取り箱に入れる") { sendShare(item) }
                                .buttonStyle(.borderless)
                                .frame(minHeight: 44)
                                .disabled(sendingShares)
                        } else if let payload = NoahInboxHandoff.sharePayload(for: item) {
                            ShareLink(
                                item: payload,
                                subject: Text(item.title),
                                message: Text("Noah の受け取り箱へ")
                            ) {
                                Label("Noah に送るショートカットで渡す", systemImage: "square.and.arrow.up")
                                    .frame(minHeight: 44)
                            }
                            Text("ショートカットではリンクだけを渡します。文と画像も入れる時は、上で鍵を入れてください。")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        } else {
                            Text("受け取り箱に入れるには、上で鍵を入れてください。")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                    }
                }
            }
        }
    }

    private func refreshShares() {
        inboxKeySaved = NoahInboxKey.read() != nil
        sharedItems = NoahShareInbox.read()
    }

    private func resendShares() {
        refreshShares()
        guard inboxKeySaved, !sendingShares else { return }
        sendingShares = true
        Task { @MainActor in
            await NoahInboxSender.resendWaiting()
            sendingShares = false
            refreshShares()
        }
    }

    private func sendShare(_ item: NoahShareItem) {
        guard !sendingShares else { return }
        guard let key = NoahInboxKey.read() else {
            refreshShares()
            return
        }
        sendingShares = true
        Task { @MainActor in
            _ = await NoahInboxSender.send(item, key: key)
            sendingShares = false
            refreshShares()
        }
    }

    private func refresh() {
        connected = CompanionAccess.connection() != nil
    }
}
