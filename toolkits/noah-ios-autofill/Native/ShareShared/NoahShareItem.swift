import Foundation

/// 本人が共有メニューで選んだ物だけを持つ。URL・題名・文と、画像 1 枚。ページ本文と認証情報は持たない。
struct NoahShareItem: Codable, Equatable, Identifiable {
    /// 受け取り箱へ送る時の番号にもなる。送り直しても変えないので、サーバでは 1 件になる。
    let id: UUID
    let url: String
    let title: String
    let text: String?
    /// 画像の種類（image/jpeg など）。画像が無ければ nil。中身は別のファイルに置く。
    let imageType: String?
    let receivedAt: Date
    /// true の時だけ、電波が戻った後に自動で送り直す。
    var waiting: Bool?
    /// 送り直しに使う鍵の指紋。鍵そのものは持たない。今の鍵と違えば、自動では送らない。
    var waitingKey: String?
    /// 送れなかった理由。画面に出す。
    var problem: String?

    init?(url: URL?, title: String, text: String = "", imageType: String? = nil, receivedAt: Date = Date()) {
        if let url {
            guard ["http", "https"].contains(url.scheme?.lowercased() ?? "") else { return nil }
        }
        let cleanText = String(text.trimmingCharacters(in: .whitespacesAndNewlines).prefix(2_000))
        guard url != nil || !cleanText.isEmpty || imageType != nil else { return nil }
        self.id = UUID()
        self.url = url?.absoluteString ?? ""
        let cleanTitle = title.trimmingCharacters(in: .whitespacesAndNewlines)
        let firstLine = cleanText.split(whereSeparator: \.isNewline).first.map(String.init)
        let fallback = url.map { $0.host ?? $0.absoluteString } ?? firstLine ?? "写真"
        self.title = String((cleanTitle.isEmpty ? fallback : cleanTitle).prefix(200))
        self.text = cleanText.isEmpty ? nil : cleanText
        self.imageType = imageType
        self.receivedAt = receivedAt
        self.waiting = nil
        self.waitingKey = nil
        self.problem = nil
    }

    /// この鍵で送り直すのを待つ。
    mutating func wait(for key: String) {
        waiting = true
        waitingKey = NoahInboxKey.mark(key)
    }

    /// 自動では送らない。本人が押した時だけ送る。
    mutating func hold() {
        waiting = false
        waitingKey = nil
    }

    /// 今の鍵で、自動で送ってよいか。鍵の指紋が無い物も送らない。
    func mayResend(with key: String) -> Bool {
        waiting == true && waitingKey == NoahInboxKey.mark(key)
    }
}

/// 鍵をアプリに入れていない時は、本人が選ぶ既存のショートカットで送る。
enum NoahInboxHandoff {
    static let inboxURL = URL(string: "https://avoado.si/noah/inbox")!

    /// ShareLink sends this URL only after the person chooses a destination.
    /// The title is supplied as ShareLink's subject by the app view.
    static func sharePayload(for item: NoahShareItem) -> URL? {
        URL(string: item.url)
    }
}

/// App Group の共有領域。1 件を 1 ファイルに置き、アプリと拡張が同時に書いても、ほかの 1 件を消さない。
enum NoahShareInbox {
    static let appGroup = "group.si.avoado.noah.autofill"
    /// サーバの NOAH_INBOX_IMAGE_MAX_BYTES と同じ値。
    static let imageMaxBytes = 8 * 1024 * 1024
    private static let limit = 20

    static func directory() -> URL? {
        guard var directory = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup)?
            .appendingPathComponent("NoahShare", isDirectory: true) else { return nil }
        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            var attributes = URLResourceValues()
            attributes.isExcludedFromBackup = true
            try directory.setResourceValues(attributes)
            return directory
        } catch {
            return nil
        }
    }

    private static func itemURL(_ id: UUID, in directory: URL) -> URL {
        directory.appendingPathComponent("\(id.uuidString).json", isDirectory: false)
    }

    private static func imageURL(_ id: UUID, in directory: URL) -> URL {
        directory.appendingPathComponent("\(id.uuidString).image", isDirectory: false)
    }

    /// 新しい順。
    static func read() -> [NoahShareItem] {
        guard let directory = directory() else { return [] }
        moveOldList(to: directory)
        let files = (try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)) ?? []
        return files
            .filter { $0.pathExtension == "json" }
            .compactMap { file in
                guard let data = try? Data(contentsOf: file) else { return nil }
                return try? JSONDecoder().decode(NoahShareItem.self, from: data)
            }
            .sorted { $0.receivedAt > $1.receivedAt }
    }

    /// 端末に今ある 1 件を読み直す。送って消した物は nil。
    static func read(_ id: UUID) -> NoahShareItem? {
        guard let directory = directory(), let data = try? Data(contentsOf: itemURL(id, in: directory)) else { return nil }
        return try? JSONDecoder().decode(NoahShareItem.self, from: data)
    }

    static func image(for item: NoahShareItem) -> Data? {
        guard item.imageType != nil, let directory = directory() else { return nil }
        return try? Data(contentsOf: imageURL(item.id, in: directory))
    }

    /// いっぱいの時は、送る予定の無い古い物から空ける。送り直しを待つ物は消さず、新しい物を断る。
    @discardableResult
    static func append(_ item: NoahShareItem, image: Data? = nil) -> Bool {
        guard let directory = directory(), (item.imageType != nil) == (image != nil) else { return false }
        var items = read()
        while items.count >= limit {
            guard let old = items.lastIndex(where: { $0.waiting != true }) else { return false }
            remove(items.remove(at: old))
        }
        do {
            if let image {
                try image.write(to: imageURL(item.id, in: directory), options: [.atomic, .completeFileProtection])
            }
            try write(item, in: directory)
            return true
        } catch {
            remove(item)
            return false
        }
    }

    /// もう片方が先に送って消した物を、書き戻さない。
    static func update(_ item: NoahShareItem) {
        guard let directory = directory(),
              FileManager.default.fileExists(atPath: itemURL(item.id, in: directory).path) else { return }
        try? write(item, in: directory)
    }

    static func remove(_ item: NoahShareItem) {
        guard let directory = directory() else { return }
        try? FileManager.default.removeItem(at: itemURL(item.id, in: directory))
        try? FileManager.default.removeItem(at: imageURL(item.id, in: directory))
    }

    private static func write(_ item: NoahShareItem, in directory: URL) throws {
        try JSONEncoder().encode(item).write(to: itemURL(item.id, in: directory), options: [.atomic, .completeFileProtection])
    }

    /// 前の版の「1 つのファイルに一覧」を、1 件 1 ファイルに移す。
    private static func moveOldList(to directory: URL) {
        let old = directory.deletingLastPathComponent().appendingPathComponent("noah-share-items.json", isDirectory: false)
        guard let data = try? Data(contentsOf: old),
              let items = try? JSONDecoder().decode([NoahShareItem].self, from: data) else { return }
        do {
            for item in items { try write(item, in: directory) }
            try FileManager.default.removeItem(at: old)
        } catch {
            return
        }
    }
}
