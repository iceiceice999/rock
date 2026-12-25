import SwiftUI

struct Discover: View {
    @Bindable var directory: Directory
    @Binding var tab: SectionTab
    @Environment(Shelf.self) private var shelf
    @AppStorage("intro.dismissed") private var dismissed = false
    @AppStorage("intro.opened") private var opened = false
    @AppStorage("intro.tried") private var tried = false
    @AppStorage("intro.saved") private var bookmarked = false
    @AppStorage("hide.examples") private var hideExamples = false
    @State private var showSearch = false
    @State private var draft = ""
    @State private var tooLong = false
    @State private var web: WebDestination?
    @FocusState private var searching: Bool
    private var local: [Helper] {
        Helper.all.filter { directory.request.matches($0.card) && shelf.visible($0.card) }
    }
    private var shown: [Agent] {
        if directory.examples && hideExamples { return [] }
        return directory.cards.filter { $0.localID == nil && shelf.visible($0) }
    }
    var body: some View {
        VStack(spacing:0) {
            header
            if showSearch {
                searchBar
                if tooLong { Text("200文字以内で検索してください。").font(.footnote).foregroundStyle(.orange).padding(.top,6) }
            }
            topics
            ScrollViewReader { reader in
                ScrollView {
                    LazyVStack(alignment:.leading,spacing:17) {
                        Color.clear.frame(height:1).id("start")
                        if !dismissed && directory.request.isDefault {
                            StartHere(visited:opened, tried:tried, saved:bookmarked, dismiss:{ dismissed = true })
                                .padding(.horizontal,16)
                        }
                        if !local.isEmpty { quickTools }
                        listings
                    }.padding(.bottom,28)
                }
                .scrollDismissesKeyboard(.interactively)
                .refreshable { await directory.update() }
                .onChange(of:directory.request) { _,_ in reader.scrollTo("start",anchor:.top) }
            }
        }
        .background(Color.canvas.ignoresSafeArea())
        .toolbar(.hidden, for:.navigationBar)
        .task(id:directory.request) { await directory.loadIfNeeded() }
        .sheet(item:$web) { NoahWeb(destination:$0).ignoresSafeArea() }
        .onChange(of:shelf.saved.count) { _,count in if count > 0 { bookmarked = true } }
    }
    private var header: some View {
        HStack(spacing:4) {
            Image("NoahMark").resizable().scaledToFit().frame(width:38,height:38).accessibilityHidden(true)
            Text("Nöah").font(.system(.title,design:.rounded,weight:.heavy)).tracking(-1)
                .accessibilityLabel("Noah").accessibilityAddTraits(.isHeader)
            Spacer()
            Button { tab = .eve } label: {
                Label("Eve",systemImage:"sparkles").font(.subheadline.bold())
                    .foregroundStyle(Color.amber).fixedSize().padding(.horizontal,9).frame(minHeight:44)
            }.accessibilityIdentifier("open-eve")
            Button {
                showSearch.toggle()
                if !showSearch { draft = ""; directory.request.text = "" }
            } label: { Image(systemName:showSearch ? "xmark" : "magnifyingglass").font(.title3).frame(width:44,height:44) }
                .accessibilityLabel(showSearch ? "検索を閉じる":"検索").accessibilityIdentifier("search")
            Menu {
                Picker("並び順",selection:$directory.request.newest) {
                    Text("おすすめ").tag(false)
                    Text("新着").tag(true)
                }
                Button("困りごとから選ぶ", systemImage:"lightbulb") { web = WebDestination("/noah/pain") }
                Button("Web版を開く", systemImage:"safari") { web = WebDestination("/noah") }
                if dismissed { Button("はじめ方を表示",systemImage:"list.bullet") { dismissed = false } }
            } label: { Image(systemName:"ellipsis.circle").font(.title3).frame(width:44,height:44) }
                .accessibilityLabel("一覧の設定")
        }.padding(.horizontal,12).foregroundStyle(.white)
    }
    private var searchBar: some View {
        HStack {
            Image(systemName:"magnifyingglass").foregroundStyle(.secondary)
            TextField("Agent名や目的で検索",text:$draft)
                .textInputAutocapitalization(.never).autocorrectionDisabled()
                .focused($searching).submitLabel(.search).onSubmit { search() }
                .accessibilityIdentifier("search-field")
                .onAppear { searching = true; tooLong = false }
                .onChange(of:draft) { _,value in if tooLong && value.utf16.count <= 200 { tooLong = false } }
            if !draft.isEmpty {
                Button { draft = ""; directory.request.text = "" } label: {
                    Image(systemName:"xmark.circle.fill").foregroundStyle(.secondary).frame(width:44,height:44)
                }.accessibilityLabel("入力を消す")
            }
            Button("検索",action:search).fontWeight(.semibold).frame(minWidth:44,minHeight:44)
        }.padding(.horizontal,12).background(Color.panel,in:RoundedRectangle(cornerRadius:15))
        .padding(.horizontal,16).padding(.top,8)
    }
    private func search() {
        searching = false
        let value = draft.trimmingCharacters(in:.whitespacesAndNewlines)
        tooLong = value.utf16.count > 200
        guard !tooLong else { return }
        draft = value
        directory.request.text = value
    }
    private var topics: some View {
        ScrollView(.horizontal,showsIndicators:false) {
            HStack(spacing:21) {
                ForEach(Category.all) { item in
                    let chosen = directory.request.topic == item.id
                    Button { directory.request.topic = item.id } label: {
                        Text(item.title).font(.subheadline.weight(chosen ? .bold:.medium))
                            .foregroundStyle(chosen ? Color.white:Color(white:0.71)).frame(minWidth:44,minHeight:46)
                            .overlay(alignment:.bottom) { if chosen { Capsule().fill(Color.amber).frame(height:3) } }
                            .contentShape(Rectangle())
                    }.accessibilityAddTraits(chosen ? .isSelected : [])
                }
            }.padding(.horizontal,17)
        }.overlay(alignment:.bottom) { Divider() }
    }
    private var quickTools: some View {
        ScrollView(.horizontal,showsIndicators:false) {
            HStack(spacing:16) {
                ForEach(local) { h in
                    NavigationLink {
                        HelperPage(helper:h).onAppear { tried = true; shelf.viewed(h.card) }
                    } label: {
                        VStack(spacing:7) {
                            Image(systemName:h.icon).font(.title3.weight(.medium)).foregroundStyle(Color.amber)
                                .frame(width:50,height:50).background(Color.amber.opacity(0.115),in:Circle())
                            Text(h.name).font(.caption.weight(.medium)).foregroundStyle(.white)
                        }.frame(minWidth:54)
                    }.accessibilityIdentifier("quick-" + h.id).accessibilityHint(h.task)
                }
            }.padding(.horizontal,16)
        }
    }
    @ViewBuilder private var listings: some View {
        HStack(alignment:.firstTextBaseline) {
            Text(directory.near ? "近い候補" : directory.request.text.isEmpty ? (directory.request.newest ? "新着のAgent" : "おすすめのAgent") : "検索結果")
                .font(.headline).accessibilityAddTraits(.isHeader)
            Spacer()
            if directory.loading { ProgressView().controlSize(.small) }
            if directory.examples {
                Button(hideExamples ? "見本を表示" : "見本を隠す") { hideExamples.toggle() }
                    .font(.caption).frame(minHeight:44)
            }
        }.padding(.horizontal,17)
        if let message = directory.message {
            HStack {
                Text(message).font(.footnote).foregroundStyle(.secondary)
                Spacer()
                Button("再試行") { Task { await directory.update() } }.frame(minHeight:44).disabled(directory.loading)
            }.padding(.horizontal,16)
        }
        if directory.loading && shown.isEmpty {
            LazyVGrid(columns:[GridItem(.flexible()),GridItem(.flexible())],spacing:14) {
                ForEach(0..<4,id:\.self) { _ in
                    RoundedRectangle(cornerRadius:18).fill(Color.panel).aspectRatio(0.8,contentMode:.fit)
                }
            }.padding(.horizontal,16).accessibilityHidden(true)
        } else if shown.isEmpty && directory.cursor == nil {
            ContentUnavailableView {
                Label(directory.examples ? "保存したものも使えます" : "該当するAgentがありません",systemImage:directory.examples ? "wifi.slash":"magnifyingglass")
            } description: {
                Text(directory.examples ? "ツールは通信なしで動きます。" : "別の言葉を試すか、カテゴリを変えてください。")
            } actions: {
                Button("条件をリセット") { directory.request = Query(); draft = ""; hideExamples = false }
                Button("ツールを開く") { tab = .tools }
            }
        } else {
            AgentGrid(agents:shown) { a in opened = true; shelf.viewed(a) }
        }
        if directory.cursor != nil {
            Button { Task { await directory.update(more:true) } } label: {
                Text("さらに見る").fontWeight(.semibold).frame(maxWidth:.infinity,minHeight:46)
            }.buttonStyle(.bordered).disabled(directory.loading).padding(.horizontal,16)
        }
    }
}

private struct StartHere: View {
    let visited, tried, saved: Bool
    let dismiss: () -> Void
    @State private var expanded = false
    var count: Int { [visited,tried,saved].filter { $0 }.count }
    var body: some View {
        VStack(alignment:.leading, spacing:3) {
            HStack(spacing:10) {
                Button { expanded.toggle() } label: {
                    HStack(spacing:10) {
                        ZStack {
                            Circle().stroke(.white.opacity(0.17),lineWidth:2)
                            Circle().trim(from:0,to:Double(count)/3).stroke(Color.sea,style:StrokeStyle(lineWidth:2,lineCap:.round)).rotationEffect(.degrees(-90))
                            Text("\(count)/3").font(.caption2.bold()).monospacedDigit()
                        }.frame(width:33,height:33)
                        Text(count == 3 ? "準備ができました" : "登録せずに試してみる").font(.subheadline.weight(.semibold)).multilineTextAlignment(.leading)
                        Spacer()
                        Image(systemName:expanded ? "chevron.up":"chevron.down").font(.caption)
                    }.frame(minHeight:48).contentShape(Rectangle())
                }.accessibilityIdentifier("first-steps")
                Button(action:dismiss) { Image(systemName:"xmark").font(.footnote).foregroundStyle(.secondary).frame(width:44,height:44) }.accessibilityLabel("案内を閉じる")
            }
            if expanded {
                row("丸いアイコンからツールを開く",tried)
                row("表紙をタップして詳細を見る",visited)
                row("しおりを押して保存する",saved).padding(.bottom,10)
            }
        }.padding(.leading,12).foregroundStyle(.white)
            .background(Color.panel,in:RoundedRectangle(cornerRadius:16))
    }
    func row(_ text:String,_ done:Bool) -> some View {
        Label(text,systemImage:done ? "checkmark.circle.fill":"circle").font(.subheadline)
            .strikethrough(done).foregroundStyle(done ? Color.sea:Color.white).padding(.vertical,3)
    }
}
