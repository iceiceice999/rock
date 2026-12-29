import SwiftUI

struct MoreView: View {
    @Environment(ComputeManager.self) private var compute
    let chat: Conversation
    @Environment(Shelf.self) private var shelf
    @AppStorage("intro.dismissed") private var dismissed = false
    @AppStorage("hide.examples") private var hideExamples = false
    @State private var erase = false
    var body: some View {
        List {
            Section {
                Button { compute.open() } label: {
                    HStack {
                        Label("みんなの計算", systemImage:"atom")
                        Spacer()
                        Text(compute.running ? "計算中" : compute.enabled ? "オン" : "オフ").foregroundStyle(.secondary)
                        Image(systemName:"chevron.forward").font(.caption)
                    }.frame(minHeight:44)
                }.accessibilityIdentifier("compute-open")
            }
            Section {
                WebRow("Noah ホーム","globe","/noah")
                WebRow("実行中の仕事","clock","/noah/manage/work")
                WebRow("成果を受け取る","tray.full","/noah/my/cloud-results")
                WebRow("保存したもの", "bookmark",url:NoahURL.make("/noah/manage/cloud",[.init(name:"tab",value:"boards"),.init(name:"view",value:"saved")]))
                WebRow("EveでAgentを作る","sparkles","/noah/engineering")
                WebRow("受け取り箱","tray","/noah/inbox")
                WebRow("プロフィール","person.crop.circle",url:NoahURL.make("/noah/manage/cloud",[.init(name:"view",value:"profile")]))
                WebRow("接続と実行先","externaldrive.connected.to.line.below","/noah/manage/connections")
                WebRow("操作の設定","slider.horizontal.3","/noah/preferences")
            } header: { Text("NoahのWeb版") } footer: {
                Text("矢印のある項目はWeb版を開きます。アプリ内の保存とEveの会話はWeb版に同期されません。")
            }
            Section("見つける") {
                WebRow("困りごとから選ぶ","lightbulb","/noah/pain")
                WebRow("Agentの見本帳","rectangle.stack",url:URL(string:NoahURL.origin + "/noah/learn#agent-examples")!)
                WebRow("学ぶ","book","/noah/learn")
                WebRow("コミュニティ","person.2","/noah/community")
            }
            Section("このiPhone") {
                Toggle("はじめ方を表示",isOn:Binding(get:{ !dismissed },set:{ dismissed = !$0 }))
                Toggle("オフラインで見本を表示",isOn:Binding(get:{ !hideExamples },set:{ hideExamples = !$0 }))
                if shelf.hiddenCount > 0 {
                    Button("非表示の\(shelf.hiddenCount)件を戻す") { shelf.unhide() }
                }
                Button("保存・履歴・会話を消す",role:.destructive) { erase = true }
            }
            Section("サポート") {
                NavigationLink("アプリでのデータの扱い") { PrivacyView() }
                WebRow("プライバシーポリシー","hand.raised",url:URL(string:"https://github.com/iceiceice999/rock/blob/main/toolkits/noah-ios/PRIVACY.md")!)
                WebRow("利用規約","doc.plaintext","/noah/terms")
                WebRow("ヘルプ","questionmark.circle","/noah/help")
                Link("サポートに連絡",destination:URL(string:"mailto:smash@avoado.si")!)
            }
        }.navigationTitle("メニュー")
            .alert("アプリ内の記録を消しますか？",isPresented:$erase) {
                Button("消す",role:.destructive) { chat.clear(); shelf.erase() }
                Button("キャンセル",role:.cancel) {}
            } message: {
                Text("保存、最近見たもの、非表示の設定、Eveとの会話と入力を消します。Web版や送信済みの内容には影響しません。")
            }
    }
}
struct PrivacyView: View {
    var body: some View {
        List {
            Section("このiPhoneの中で処理するもの") {
                Text("写真・QR・文章と12種類の小さなAgentは、入力をサーバーに送りません。コピー、共有するときは、渡す相手やアプリを確認してください。")
                Text("保存したAgentと直近30件の履歴、非表示にしたAgentは端末内に記録します。「メニュー」で消せます。")
            }
            Section("通信するもの") {
                Text("一覧、検索した言葉、選んだカテゴリや表紙の取得先はavoado.siです。検索は検索ボタンを押すと送信します。")
                Text("Eveでは、相談のたびに確認してから、最大4往復の会話と入力をNoah経由でCloudflare上のAIへ送ります。会話はアプリのメモリ内に残り、「会話を消す」で一時セッションとともに消せます。")
                Text("Web版には別の保存先があり、ログインや外部サービスの利用には各画面に表示される条件が適用されます。")
                WebRow("プライバシーポリシー","hand.raised",url:URL(string:"https://github.com/iceiceice999/rock/blob/main/toolkits/noah-ios/PRIVACY.md")!)
            }
        }.navigationTitle("データの扱い")
    }
}
