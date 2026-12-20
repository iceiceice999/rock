import SwiftUI
import AVKit

struct SaveButton: View {
    let agent: Agent
    @Environment(Shelf.self) private var shelf
    @AppStorage("intro.saved") private var savedOnce = false
    private var saved: Bool { shelf.contains(agent) }
    var body: some View {
        Button {
            shelf.toggle(agent)
            if shelf.contains(agent) { savedOnce = true }
        } label: {
            Image(systemName:saved ? "bookmark.fill":"bookmark")
                .font(.body.weight(.medium)).foregroundStyle(saved ? Color.sea:.white)
                .frame(width:44,height:44).contentShape(Rectangle())
        }.accessibilityLabel(saved ? "保存を解除":"保存する").accessibilityIdentifier("bookmark-" + agent.id)
        .sensoryFeedback(.selection, trigger:saved)
    }
}

private struct Cover: View {
    let agent: Agent
    let ratio: CGFloat
    @ViewBuilder var art: some View {
        if let h = Helper.all.first(where:{ $0.id == agent.instant }) {
            Image(systemName:h.icon).font(.system(size:46,weight:.light)).foregroundStyle(Color.amber)
        } else if let name = agent.art {
            Image(name).resizable().scaledToFill()
        } else if let poster = NoahURL.media(agent.pinVideo?.poster) {
            AsyncImage(url:poster) { phase in
                if let image = phase.image { image.resizable().scaledToFill() }
                else { badge }
            }
        } else { badge }
    }
    private var badge: some View {
        Image(systemName:agent.category.icon).font(.system(size:50,weight:.light))
            .foregroundStyle(.white.opacity(0.85))
    }
    var body: some View {
        let hues = [0.06,0.64,0.79,0.49,0.32,0.56,0.9]
        let hue = hues[agent.id.utf8.reduce(0) { ($0 + Int($1)) % hues.count }]
        Rectangle().fill(LinearGradient(colors:[
            Color(hue:hue,saturation:0.57,brightness:0.53),Color(hue:hue,saturation:0.72,brightness:0.18)
        ],startPoint:.topLeading,endPoint:.bottomTrailing))
        .aspectRatio(ratio,contentMode:.fit)
        .overlay { art }.clipped().accessibilityHidden(true)
    }
}

struct AgentGrid: View {
    let agents: [Agent]
    var visit: (Agent) -> Void
    @Environment(\.dynamicTypeSize) private var size
    @Environment(Shelf.self) private var shelf
    var body: some View {
        LazyVGrid(columns:Array(repeating:GridItem(.flexible(),spacing:12,alignment:.top),count:size.isAccessibilitySize ? 1:2),alignment:.leading,spacing:21) {
            ForEach(agents,id:\.key) { agent in
                NavigationLink {
                    Group {
                        if let h = Helper.all.first(where: { $0.id == agent.localID }) {
                            HelperPage(helper:h)
                        } else { AgentDetail(agent:agent) }
                    }.onAppear { visit(agent) }
                } label: {
                    VStack(alignment:.leading,spacing:7) {
                        Cover(agent:agent,ratio:0.86)
                            .overlay {
                                LinearGradient(colors:[.clear,.black.opacity(0.8)],startPoint:.center,endPoint:.bottom)
                            }
                            .overlay(alignment:.bottomLeading) {
                                Text(agent.notice == "noah-ad" ? "広告を含む" : (agent.localID != nil ? "端末内" : agent.category.title))
                                    .font(.caption.weight(.semibold)).shadow(radius:3).padding(12)
                            }.clipShape(RoundedRectangle(cornerRadius:18))
                        Text(agent.name).font(.subheadline.bold()).lineLimit(2).multilineTextAlignment(.leading)
                        Text(agent.introduced == true ? "紹介 · " + agent.info : agent.info)
                            .lineLimit(2).font(.caption).foregroundStyle(.secondary).multilineTextAlignment(.leading)
                    }.foregroundStyle(Color.white).contentShape(Rectangle())
                }
                .buttonStyle(.plain).accessibilityIdentifier("card-" + agent.id)
                .overlay(alignment:.topTrailing) {
                    SaveButton(agent:agent).background(.black.opacity(0.58),in:Circle()).padding(6)
                }
                .contextMenu {
                    ShareLink(item:agent.url)
                    Button("表示しない",systemImage:"eye.slash") { shelf.hide(agent) }
                }
            }
        }.padding(.horizontal,16)
    }
}

private struct Film: View {
    let url: URL
    @State private var player: AVPlayer?
    var body: some View {
        VideoPlayer(player:player).aspectRatio(1.5,contentMode:.fit)
            .onAppear { let movie = AVPlayer(url:url); movie.isMuted = true; player = movie; movie.play() }
            .onDisappear { player?.pause(); player = nil }
    }
}

struct AgentDetail: View {
    let agent: Agent
    @Environment(Shelf.self) private var shelf
    @Environment(\.dismiss) private var dismiss
    @State private var web: WebDestination?
    @State private var playing = false
    @State private var report = false
    @Environment(\.openURL) private var openURL
    @State private var cannotReport = false
    var body: some View {
        ScrollView {
            VStack(alignment:.leading,spacing:18) {
                if let url = NoahURL.media(agent.pinVideo?.url), url.pathExtension == "mp4", playing {
                    Film(url:url).clipShape(RoundedRectangle(cornerRadius:22))
                } else {
                    Cover(agent:agent,ratio:1.36).clipShape(RoundedRectangle(cornerRadius:22))
                        .overlay {
                            if NoahURL.media(agent.pinVideo?.url)?.pathExtension == "mp4" {
                                Button { playing = true } label: {
                                    Image(systemName:"play.fill").padding(18).background(.ultraThinMaterial,in:Circle())
                                }.foregroundStyle(.white).accessibilityLabel("表紙を再生")
                            }
                        }
                }
                VStack(alignment:.leading,spacing:9) {
                    Text(agent.category.title).font(.subheadline.bold()).foregroundStyle(Color.amber)
                    Text(agent.name).font(.title.bold()).textSelection(.enabled)
                    if agent.notice == "noah-ad" { Text("広告を含む").font(.caption) }
                    if let provider = agent.provider, !provider.isEmpty {
                        Label(provider,systemImage:"person.crop.circle").foregroundStyle(.secondary).font(.subheadline)
                    }
                }
                Text(agent.info).lineSpacing(5).textSelection(.enabled)
                Divider()
                Text(agent.introduced == true ? "このAgentは紹介のみです。利用条件は詳細ページで確認できます。" : "接続先や料金はNoahの詳細ページで確認できます。開くだけで依頼が送られることはありません。")
                    .font(.subheadline).foregroundStyle(.secondary)
                Button("このAgentを表示しない",systemImage:"eye.slash") { shelf.hide(agent); dismiss() }.frame(minHeight:44)
                Button("問題を報告する",systemImage:"flag") { report = true }.frame(minHeight:44)
            }.padding(18)
        }
        .background(Color.canvas.ignoresSafeArea())
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItemGroup(placement:.topBarTrailing) {
                ShareLink(item:agent.url) { Image(systemName:"square.and.arrow.up") }.accessibilityLabel("Agentを共有")
                SaveButton(agent:agent)
            }
        }
        .safeAreaInset(edge:.bottom) {
            Button { web = WebDestination(agent.url) } label: {
                Label("Noahで詳細を開く",systemImage:"arrow.up.right").fontWeight(.bold)
                    .frame(maxWidth:.infinity,minHeight:40)
            }.buttonStyle(.borderedProminent).foregroundStyle(.black).padding(.horizontal).padding(.vertical,8)
                .background(.ultraThinMaterial)
        }
        .confirmationDialog("報告にはこのAgentのURLを添付します。内容は送信前に編集できます。",isPresented:$report,titleVisibility:.visible) {
            Button("メールを作成") {
                var u = URLComponents()
                u.scheme = "mailto"
                u.path = "smash@avoado.si"
                u.queryItems = [.init(name:"subject",value:"Noah / 掲載内容の報告"),.init(name:"body",value:agent.url.absoluteString + "\n\n問題の内容\n")]
                if let url = u.url { openURL(url) { ok in if !ok { cannotReport = true } } }
            }
            Button("キャンセル",role:.cancel) {}
        }.alert("メールを開けませんでした",isPresented:$cannotReport) {
            Button("閉じる",role:.cancel) {}
        } message: { Text("smash@avoado.si 宛に、問題の内容とAgentのURLをお知らせください。") }
        .sheet(item:$web) { NoahWeb(destination:$0).ignoresSafeArea() }
    }
}

struct SavedShelf: View {
    @Binding var tab: SectionTab
    @Environment(Shelf.self) private var shelf
    @State private var history = false
    private var cards: [Agent] { history ? shelf.recent : shelf.saved }
    var body: some View {
        ScrollView {
            Picker("一覧",selection:$history) {
                Text("保存したもの").tag(false)
                Text("最近見たもの").tag(true)
            }.pickerStyle(.segmented).padding()
            if cards.isEmpty {
                ContentUnavailableView {
                    Label(history ? "履歴はありません" : "また使いたいものを、ここに",systemImage:history ? "clock" : "bookmark")
                } description: {
                    Text(history ? "詳細を開くと、ここに最大30件まで並びます。" : "表紙のしおりを押すと、このiPhoneに保存できます。")
                } actions: {
                    Button("Agentを探す") { tab = .discover }.buttonStyle(.borderedProminent).foregroundStyle(.black)
                }.padding(.top,40)
            } else { AgentGrid(agents:cards) { shelf.viewed($0) } }
        }.navigationTitle("保存").background(Color.canvas)
            .toolbar { if history && !cards.isEmpty { Button("履歴を消す") { shelf.clearHistory() } } }
    }
}
