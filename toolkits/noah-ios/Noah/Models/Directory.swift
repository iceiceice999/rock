import Foundation

enum NoahURL {
    static let origin = "https://avoado.si"
    static func make(_ path: String, _ query: [URLQueryItem] = []) -> URL {
        var u = URLComponents()
        u.scheme = "https"
        u.host = "avoado.si"
        u.path = path
        if !query.isEmpty { u.queryItems = query; u.percentEncodedQuery = u.percentEncodedQuery?.replacingOccurrences(of:"+", with:"%2B") }
        return u.url ?? URL(string: "https://avoado.si/noah")!
    }
    static func media(_ value: String?) -> URL? {
        guard let value, value.utf8.count < 360, !value.contains(".."), !value.contains("%"),
              !value.contains("\\"), !value.hasPrefix("//"),
              let url = URL(string: value, relativeTo: make("/"))?.absoluteURL,
              url.scheme == "https", url.host == "avoado.si", url.port == nil,
              url.user == nil, url.password == nil, url.query == nil, url.fragment == nil,
              url.path.hasPrefix("/noah/") || url.path.hasPrefix("/brand/"),
              ["jpeg","png","jpg","webp","mp4"].contains(url.pathExtension.lowercased()) else { return nil }
        return url
    }
}

struct Category: Identifiable, Hashable {
    let id: String
    let title: String
    let icon: String
    init(_ id: String, _ title: String, _ icon: String) { self.id = id; self.title = title; self.icon = icon }
    static let all = [
        Category("", "すべて", "square.grid.2x2"),
        Category("media","画像・動画・音","photo.stack"),
        Category("life","暮らし","leaf"),
        Category("words","言葉・文章","text.quote"),
        Category("work","仕事","briefcase"),
        Category("research","調べもの","binoculars"),
        Category("learn","学び","book"),
        Category("dev","開発","chevron.left.forwardslash.chevron.right"),
        Category("data","データ","chart.bar"),
        Category("assist","アシスタント","wand.and.stars"),
        Category("money","お金・税","yensign.circle"),
        Category("other","いろいろ","square.grid.3x3")
    ]
}

struct Agent: Codable, Identifiable, Hashable {
    struct Market: Codable, Hashable { let kind: String; let key: String }
    struct Clip: Codable, Hashable { let url: String?; let poster: String?; let webp: String? }
    struct Source: Codable, Hashable { let source: String? }
    let id: String
    let name: String
    let summary: String
    var provider: String? = nil
    var summaryJa: String? = nil
    var topic: String? = nil
    var feedbackId: String? = nil
    var instant: String? = nil
    var pinVideo: Clip? = nil
    var marketplace: Market? = nil
    var external: Bool? = nil
    var sources: [Source]? = nil
    var introduced: Bool? = nil
    var notice: String? = nil
    var pinVideoTitleJa: String? = nil
    var oneTap: Bool? = nil
    var host: String? = nil

    var key: String { feedbackId ?? id }
    var info: String { if let summaryJa, !summaryJa.isEmpty { return summaryJa }; return summary }
    var category: Category { Category.all.first { $0.id == topic } ?? Category.all[Category.all.count-1] }
    var localID: String? { Helper.all.first(where: { $0.id == instant })?.id }
    var url: URL {
        if let localID { return NoahURL.make("/noah", [.init(name:"helper", value:localID)]) }
        if let m = marketplace {
            if m.kind == "tool" {
                if ["coconala","mr-citations","mr-free-article"].contains(m.key) {
                    return NoahURL.make("/noah/discover/agent", [.init(name:"id", value:"market:tool:" + m.key)])
                }
                if m.key.range(of: #"^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,180}$"#, options:.regularExpression) != nil {
                    return NoahURL.make("/noah/tools/" + m.key)
                }
                return NoahURL.make("/noah", [.init(name:"q", value:name)])
            }
            if ["package","model"].contains(m.kind) {
                return NoahURL.make("/noah",[.init(name:m.kind, value:m.key)])
            }
        }
        let discovered = external == true || sources?.isEmpty == false
        return NoahURL.make(discovered ? "/noah/discover/agent" : "/noah/ready/agent",
                            [.init(name:"id", value:discovered ? key : id)])
    }
    var isVisible: Bool {
        guard !name.isEmpty, !id.isEmpty, !id.contains("dev.noah-akira.agent"),
              marketplace?.key.hasPrefix("dev.noah-akira.agent") != true else { return false }
        let content = [name, id, provider ?? "", summary, summaryJa ?? "", pinVideoTitleJa ?? ""]
            .joined(separator: " ").precomposedStringWithCompatibilityMapping.lowercased()
        let filter = #"nsfw|r[ -]?18|18\s?\+|adult\b|eroti|hentai|porn|nudify|uncensored|abliterated|アダルト|エロ|無修正|無検閲|官能|性的画像|購入テスト"#
        return content.range(of: filter, options:.regularExpression) == nil
    }

    var art: String? { Self.covers[id] }
    private static let covers = [
        "mcp-registry:ai.openstays/property-passports": "OpenStays",
        "mcp-registry:ai.memegician/memegician": "Memegician",
        "mcp-registry:ai.makeviral/makeviral": "MakeViral",
        "mcp-registry:ai.loafy/loafy": "Loafy",
        "mcp-registry:ai.kavel/kavel-mcp": "Kavel",
        "mcp-registry:ai.fluxink/fci-mcp": "Fluxink",
        "mcp-registry:ai.dreaminterpreter/dictionary": "Dream",
        "mcp-registry:ai.amigurumi/patterns": "Amigurumi",
        "project-95213343476c8c463053b79177815b62226d25ec045f5753b5e4cc46fc66864d": "Atsurae"
    ]
    // A small, labelled, offline selection of public listings. Never simulate a job.
    static let examples: [Agent] = [
        Agent(id:"mcp-registry:ai.openstays/property-passports",name:"OpenStays",summary:"短期滞在できる宿泊施設の情報を探す",provider:"OpenStays",topic:"life"),
        Agent(id:"mcp-registry:ai.memegician/memegician",name:"Memegician",summary:"ミームのテンプレートや流行を探す",provider:"Memegician",topic:"media"),
        Agent(id:"mcp-registry:ai.makeviral/makeviral",name:"MakeViral",summary:"動画のトレンドやテンプレートを探す",provider:"MakeViral",topic:"media"),
        Agent(id:"mcp-registry:ai.fluxink/fci-mcp",name:"Fluxink",summary:"手書きの文字をテキストにする",provider:"Fluxink",topic:"words"),
        Agent(id:"mcp-registry:ai.kavel/kavel-mcp",name:"Kavel",summary:"写真と動画の編集機能を調べる",provider:"Kavel",topic:"media"),
        Agent(id:"mcp-registry:ai.amigurumi/patterns",name:"amigurumi.ai",summary:"あみぐるみの編み図を探す",provider:"amigurumi.ai",topic:"life")
    ]
}

struct Helper: Identifiable, Hashable {
    let id: String, name: String, icon: String, task: String, example: String, topic: String
    var card: Agent { Agent(id:"noah-wish:" + id, name:name, summary:task, provider:"Noah",topic:topic,instant:id) }
    static let all: [Helper] = [
        Helper(id:"split",name:"わりかん",icon:"yensign",task:"割り勘を計算します。",example:"1万2千円を4人で",topic:"life"),
        Helper(id:"pack",name:"もちもの",icon:"suitcase.rolling",task:"持ち物の一覧を作ります。",example:"2泊3日の温泉旅行",topic:"life"),
        Helper(id:"list",name:"やること",icon:"checklist",task:"話した事を、やる事の一覧にします。",example:"洗濯、買い物、メールの返事",topic:"life"),
        Helper(id:"days",name:"あと何日",icon:"calendar",task:"その日まで、あと何日かを数えます。",example:"クリスマスまであと何日",topic:"life"),
        Helper(id:"timer",name:"タイマー",icon:"timer",task:"時間をはかります。",example:"3分",topic:"life"),
        Helper(id:"cards",name:"たんごカード",icon:"rectangle.stack",task:"覚えたい言葉を、めくるカードにします。",example:"apple りんご、river 川",topic:"learn"),
        Helper(id:"pick",name:"きめる",icon:"dice",task:"迷った時に、1 つ選びます。",example:"カレーかラーメンかどっち",topic:"life"),
        Helper(id:"menu",name:"こんだて",icon:"frying.pan",task:"献立と、買い物の一覧を作ります。",example:"3日分の献立",topic:"life"),
        Helper(id:"letter",name:"てがみ",icon:"envelope",task:"お礼・お断り・お詫びの文を作ります。",example:"田中さんに飲み会を断る",topic:"work"),
        Helper(id:"snack",name:"たべたい",icon:"carrot",task:"今に合う食べ物を、3 つ出します。",example:"甘いもの食べたい",topic:"life"),
        Helper(id:"clean",name:"そうじ",icon:"bubbles.and.sparkles",task:"今日の 15 分のそうじを出します。",example:"掃除したい",topic:"life"),
        Helper(id:"breath",name:"しんこきゅう",icon:"wind",task:"1 分だけ、いっしょに息をします。",example:"落ち着きたい",topic:"life"),
    ]
}

struct Query: Hashable {
    var text = ""
    var topic = ""
    var newest = false
    var isDefault: Bool { text.isEmpty && topic.isEmpty && !newest }
    func url(cursor: String?) -> URL {
        var items = [URLQueryItem(name:"lang", value:"ja"), .init(name:"order",value:newest ? "new":"hot")]
        if !text.isEmpty { items.append(.init(name:"q",value:text)) }
        if !topic.isEmpty { items.append(.init(name:"topic",value:topic)) }
        if let cursor { items.append(.init(name:"cursor",value:cursor)) }
        if isDefault { items.append(.init(name:"homeVideos",value:"1")) }
        return NoahURL.make("/api/noah/discover",items)
    }
    func matches(_ item: Agent) -> Bool {
        (topic.isEmpty || item.topic == topic) && (text.isEmpty || [item.name, item.info, item.provider ?? ""].contains { $0.localizedCaseInsensitiveContains(text) })
    }
}
struct DirectoryPage: Decodable {
    let items: [Agent]
    let nextCursor: String?
    let near: Bool?
}
