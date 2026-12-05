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

    var body: some View {
        NavigationStack {
            List {
                Section("相棒との連携") {
                    Text(connected ? "このiPhoneで連携中" : "Safariで相棒とつなぐ")
                        .font(.headline)
                    Text("設定の「アプリ › Safari › 機能拡張」でNoahをオンにします。Safariで相棒を開き、ページメニューの「Noah 自動入力」で中央のロゴを押してください。もう一度押すと連携を解除します。")
                    Link(destination: CompanionAccess.companionURL) {
                        Text("Noahで相棒を開く")
                            .frame(minHeight: 44)
                    }
                }
                Section("使い方") {
                    Text("Safariでは登録フォームを開き、ページメニューのNoahから「Noahで入れる」を選びます。")
                    Text("他のアプリでは、設定の「一般 › 自動入力とパスワード」でNoahを有効にします。登録欄を長押しし、「自動入力」からNoahを選んで1項目を入力します。")
                }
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
            .navigationTitle("Noah 自動入力")
            .tint(Color(red: 0.63, green: 0.26, blue: 0.03))
            .onAppear { refresh() }
            .onChange(of: phase) { _, next in if next == .active { refresh() } }
        }
    }

    private func refresh() {
        connected = CompanionAccess.connection() != nil
    }
}
