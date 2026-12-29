import SwiftUI
import SafariServices

extension Color {
    static let canvas = Color(red:0.035,green:0.039,blue:0.051)
    static let sea = Color(red:0.57,green:0.97,blue:0.83)
    static let amber = Color(red:1,green:0.54,blue:0.24)
    static let panel = Color(white:0.102)
}

enum SectionTab: Hashable { case discover, tools, eve, saved, more }

@main
struct NoahApp: App {
    @UIApplicationDelegateAdaptor(ChargeDelegate.self) var chargeDelegate
    @Environment(\.scenePhase) private var scene
    @State private var compute = ComputeManager.shared
    @State private var shelf = Shelf()
    @State private var directory = Directory()
    @Environment(\.openURL) private var openURL
    @State private var tab = SectionTab.discover
    @State private var chat = Conversation()

    var body: some Scene {
        WindowGroup {
            TabView(selection:$tab) {
                NavigationStack {
                    Discover(directory:directory, tab:$tab)
                }.tabItem { Label("探す",systemImage:"square.grid.2x2") }.tag(SectionTab.discover)

                NavigationStack { ToolsHome() }
                    .tabItem { Label("ツール",systemImage:"square.stack.3d.up") }.tag(SectionTab.tools)

                NavigationStack { EveView(model:chat) }
                    .tabItem { Label("Eve",systemImage:"bubble.left.and.bubble.right") }.tag(SectionTab.eve)

                NavigationStack { SavedShelf(tab:$tab) }
                    .tabItem { Label("保存",systemImage:"bookmark") }.tag(SectionTab.saved)

                NavigationStack { MoreView(chat:chat) }
                    .tabItem { Label("メニュー",systemImage:"line.3.horizontal") }.tag(SectionTab.more)
            }
            .onOpenURL { url in
                guard url == EveTalkLink.widget else { return }
                openURL(EveTalkLink.voice)
            }
            .environment(shelf)
            .environment(compute)
            .onChange(of:scene, initial:true) { _, phase in compute.activity(phase == .active) }
            .sheet(isPresented:$compute.presented, onDismiss:{ compute.pause() }) {
                NavigationStack {
                    ComputeView(compute:compute)
                        .toolbar {
                            ToolbarItem(placement:.cancellationAction) {
                                Button("閉じる") { compute.presented = false }
                            }
                        }
                }
                .preferredColorScheme(.dark)
                .tint(.sea)
            }
            .preferredColorScheme(.dark)
            .tint(.sea)
            .alert("このiPhoneに保存できませんでした",isPresented:Binding(get:{ shelf.failure },set:{ shelf.failure = $0 })) {
                Button("閉じる",role:.cancel) { }
            } message: { Text("端末の空き容量やロック状態を確認してから、もう一度お試しください。") }
        }
    }
}

// Safari Services holds the web session. The app has no JavaScript bridge and
// cannot read web credentials. The app's ephemeral Eve session stays separate.
struct WebDestination: Identifiable {
    let id = UUID()
    let url: URL
    init(_ url: URL) { self.url = url }
    init(_ path: String) { self.url = NoahURL.make(path) }
}
struct NoahWeb: UIViewControllerRepresentable {
    let destination: WebDestination
    func makeUIViewController(context: Context) -> SFSafariViewController {
        let controller = SFSafariViewController(url:destination.url)
        controller.preferredControlTintColor = .systemOrange
        controller.dismissButtonStyle = .close
        return controller
    }
    func updateUIViewController(_ view: SFSafariViewController, context: Context) {}
}

struct WebRow: View {
    let text: String, icon: String
    let url: URL
    @State private var target: WebDestination?
    init(_ text:String,_ icon:String,_ path:String) { self.text=text; self.icon=icon; self.url=NoahURL.make(path) }
    init(_ text:String,_ icon:String,url:URL) { self.text=text; self.icon=icon; self.url=url }
    var body: some View {
        Button { target = WebDestination(url) } label: {
            HStack {
                Label(text,systemImage:icon)
                Spacer()
                Image(systemName:"arrow.up.right").font(.caption).foregroundStyle(.secondary)
            }.foregroundStyle(.primary).frame(minHeight:44).contentShape(Rectangle())
        }
        .accessibilityHint("ウェブページを開きます")
        .sheet(item:$target) { NoahWeb(destination:$0).ignoresSafeArea() }
    }
}

struct ToolsHome: View {
    var body: some View {
        List {
            Section {
                NavigationLink { WorkshopView() } label: {
                    HStack(spacing:14) {
                        Image(systemName:"wand.and.stars").font(.title).foregroundStyle(Color.sea)
                        VStack(alignment:.leading,spacing:5) {
                            Text("写真・QR・文章").font(.headline)
                            Text("写真を軽くする、QRを作る、文章を整える").font(.subheadline).foregroundStyle(.secondary)
                        }
                    }.padding(.vertical,8)
                }.accessibilityIdentifier("workshop")
            }
            Section {
                ForEach(Helper.all) { h in
                    NavigationLink { HelperPage(helper:h) } label: {
                        Label {
                            VStack(alignment:.leading,spacing:3) {
                                Text(h.name).fontWeight(.medium)
                                Text(h.task).font(.subheadline).foregroundStyle(.secondary)
                            }.padding(.vertical,5)
                        } icon: { Image(systemName:h.icon).foregroundStyle(Color.amber) }
                    }.accessibilityIdentifier("tool-" + h.id)
                }
            } header: { Text("小さなAgent") } footer: { Text("このページのツールは、ログインせずに端末内で使えます。") }
        }.navigationTitle("ツール")
    }
}

struct HelperPage: View {
    let helper: Helper
    var request = ""
    var body: some View {
        InstantView(id:helper.id,request:request)
            .navigationTitle(helper.name).navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement:.topBarTrailing) { SaveButton(agent:helper.card) } }
    }
}
