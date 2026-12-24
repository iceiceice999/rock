import SwiftUI

@MainActor @Observable
final class Conversation {
    var lines = [ChatLine]()
    var plan: Proposal?
    var input = ""
    var assist = false
    var busy = false
    var pending: String?
    var error: String?
    var confirmation: String?
    var consent = false
    private var pendingID: UUID?
    private var task: Task<Void,Never>?
    private var service = NoahService()

    func present() {
        let prompt = input.trimmingCharacters(in:.whitespacesAndNewlines)
        guard !busy, !prompt.isEmpty else { return }
        error = nil
        guard prompt.utf16.count <= (assist ? 4500:6000) else { error = LinkFailure.oversize.localizedDescription; return }
        pending = prompt
        pendingID = UUID()
        consent = true
    }
    func send(confirmed: Bool = false) {
        guard !busy, let prompt = pending, let id = pendingID else { return }
        let api = service
        busy = true
        error = nil
        task = Task { [weak self] in
            guard let self else { return }
            defer { if self.pendingID == id { self.busy = false } }
            do {
                let answer = try await api.ask(prompt,history:self.lines,id:id,confirm:confirmed,assist:self.assist)
                guard !Task.isCancelled, self.pendingID == id else { return }
                self.lines += [ChatLine(role:"user",content:prompt),ChatLine(role:"assistant",content:answer.reply)]
                self.plan = answer.plan
                self.input = ""
                self.pending = nil
            } catch {
                guard !Task.isCancelled, self.pendingID == id else { return }
                if case LinkFailure.confirm(let text) = error, !confirmed { self.confirmation = text }
                else { self.error = (error as? LinkFailure)?.localizedDescription ?? "接続できません。入力は残っています。" }
            }
        }
    }
    func cancel() {
        task?.cancel()
        pendingID = nil
        pending = nil
        busy = false
        confirmation = nil
        consent = false
    }
    func clear() {
        cancel()
        let old = service
        service = NoahService()
        Task { await old.forget() }
        error = nil
        lines.removeAll()
        plan = nil
        input = ""
        assist = false
    }
}

struct EveView: View {
    @Bindable var model: Conversation
    @State private var delete = false
    @State private var web: WebDestination?
    @FocusState private var focus: Bool
    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment:.leading,spacing:16) {
                    if model.lines.isEmpty { welcome }
                    ForEach(model.lines.indices,id:\.self) { i in
                        let row = model.lines[i]
                        let user = row.role == "user"
                        VStack(alignment:.leading,spacing:7) {
                            Text(user ? "あなた":"Eve").font(.caption.bold()).foregroundStyle(user ? Color.sea:Color.amber)
                            Text(verbatim:row.content).lineSpacing(4).textSelection(.enabled)
                        }.padding(15).frame(maxWidth:.infinity,alignment:.leading)
                            .background(user ? Color.panel : Color.clear,in:RoundedRectangle(cornerRadius:20))
                    }
                    if let plan = model.plan {
                        VStack(alignment:.leading,spacing:12) {
                            Label("設計案",systemImage:"point.3.connected.trianglepath.dotted").font(.headline)
                            Text(plan.outline).textSelection(.enabled).lineSpacing(5)
                            ShareLink(item:plan.outline) { Label("設計案を共有",systemImage:"square.and.arrow.up") }
                                .frame(minHeight:44)
                        }.padding().background(Color.panel,in:RoundedRectangle(cornerRadius:20))
                    }
                    if model.busy { ProgressView("Eveに相談しています").frame(maxWidth:.infinity) }
                    if let error = model.error {
                        Label(error,systemImage:"exclamationmark.circle").font(.subheadline).foregroundStyle(.orange)
                    }
                    Color.clear.frame(height:1).id("end")
                }.padding()
            }
            .scrollDismissesKeyboard(.interactively)
            .onChange(of:model.busy) { _,_ in proxy.scrollTo("end",anchor:.bottom) }
        }
        .background(Color.canvas.ignoresSafeArea())
        .safeAreaInset(edge:.bottom,spacing:0) { composer }
        .navigationTitle("Eve").navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement:.topBarTrailing) {
                Menu {
                    Button("Web版のEveを開く",systemImage:"safari") { web = WebDestination("/noah/engineering") }
                    Button("会話を消す",systemImage:"trash",role:.destructive) { delete = true }
                } label: { Image(systemName:"ellipsis.circle") }.accessibilityLabel("会話の設定")
            }
        }
        .sheet(item:$web) { NoahWeb(destination:$0).ignoresSafeArea() }
        .alert("Eveに送信しますか？",isPresented:$model.consent) {
            Button("今回送信する") { model.send() }
            Button("キャンセル",role:.cancel) { model.cancel() }
        } message: {
            Text("入力した文章と直近の会話（最大4往復）を、Noah（avoado.si）を通じてCloudflare上のAIに送ります。個人情報やパスワードは含めないでください。送信後は取り消せません。")
        }
        .alert("実行条件の確認",isPresented:Binding(get:{ model.confirmation != nil },set:{ if !$0 { model.confirmation = nil } })) {
            Button("同意して続ける") { model.send(confirmed:true) }
            Button("やめる",role:.cancel) { model.cancel() }
        } message: { Text(verbatim:model.confirmation ?? "") }
        .alert("この会話と入力を消しますか？",isPresented:$delete) {
            Button("消す",role:.destructive) { model.clear() }
            Button("キャンセル",role:.cancel) {}
        } message: { Text("アプリ内の会話と一時セッションを消します。送信済みの内容は取り消せません。") }
    }
    private var welcome: some View {
        VStack(alignment:.leading,spacing:20) {
            Image("NoahMark").resizable().frame(width:68,height:68).accessibilityHidden(true)
            Text("何を任せたいですか？").font(.title.bold())
            Text("困っていることを教えてください。Eveが進め方や使えるAgentを提案します。")
                .foregroundStyle(.secondary).lineSpacing(4)
            if model.input.isEmpty {
            ForEach(["旅行の持ち物を一緒に整理したい","議事録から次にやることを拾いたい","写真から文章を読み取る方法を教えて"],id:\.self) { example in
                Button { model.input = example; focus = false } label: {
                    HStack { Text(example).multilineTextAlignment(.leading); Spacer(); Image(systemName:"arrow.down.left") }
                        .padding(.horizontal,14).padding(.vertical,13).frame(minHeight:48)
                        .background(Color.panel,in:RoundedRectangle(cornerRadius:15))
                }.foregroundStyle(.white).disabled(model.busy)
                    .accessibilityIdentifier("example-" + example)
            }
            Text("例文を選ぶと入力欄に入ります。送信は確認後です。").font(.footnote).foregroundStyle(.secondary)
            }
        }
    }
    private var composer: some View {
        VStack(alignment:.leading,spacing:9) {
            Toggle("Agentの設計を相談",isOn:$model.assist).font(.subheadline).disabled(model.busy)
            HStack(alignment:.bottom,spacing:9) {
                TextField("Eveに相談する",text:$model.input,axis:.vertical).lineLimit(1...5)
                    .padding(12).background(.white.opacity(0.07),in:RoundedRectangle(cornerRadius:19))
                    .focused($focus).disabled(model.busy).accessibilityIdentifier("eve-prompt")
                if model.busy {
                    Button { model.cancel() } label: { Image(systemName:"stop.fill").frame(width:44,height:44) }.accessibilityLabel("応答を待つのをやめる")
                } else {
                    Button { focus = false; model.present() } label: {
                        Image(systemName:"arrow.up.circle.fill").font(.system(size:39)).frame(width:44,height:44)
                    }.accessibilityLabel("送信内容を確認").accessibilityIdentifier("eve-send")
                        .disabled(model.input.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty)
                }
            }
        }.padding(.horizontal,16).padding(.vertical,12).background(.ultraThinMaterial)
    }
}
