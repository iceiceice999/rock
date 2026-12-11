import Foundation

/// 共有拡張から受けるのは URL と題名だけ。ページ本文・画像・認証情報は持たない。
struct NoahShareItem: Codable, Equatable, Identifiable {
    let id: UUID
    let url: String
    let title: String
    let receivedAt: Date

    init?(url: URL, title: String, receivedAt: Date = Date()) {
        guard ["http", "https"].contains(url.scheme?.lowercased() ?? ""),
              !url.absoluteString.isEmpty else { return nil }
        self.id = UUID()
        self.url = url.absoluteString
        let cleanTitle = title.trimmingCharacters(in: .whitespacesAndNewlines)
        self.title = cleanTitle.isEmpty ? (url.host ?? url.absoluteString) : String(cleanTitle.prefix(200))
        self.receivedAt = receivedAt
    }
}

/// The native app does not have the web session or the Shortcut key. The
/// existing, user-authorized Shortcut remains the only sender to the inbox.
enum NoahInboxHandoff {
    static let inboxURL = URL(string: "https://avoado.si/noah/inbox")!

    /// ShareLink sends this URL only after the person chooses a destination.
    /// The title is supplied as ShareLink's subject by the app view.
    static func sharePayload(for item: NoahShareItem) -> URL? {
        URL(string: item.url)
    }
}

enum NoahShareInbox {
    static let appGroup = "group.si.avoado.noah.autofill"
    static let fileName = "noah-share-items.json"
    private static let limit = 20

    private static var fileURL: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup)?.appendingPathComponent(fileName)
    }

    static func read() -> [NoahShareItem] {
        guard let fileURL,
              let data = try? Data(contentsOf: fileURL),
              let items = try? JSONDecoder().decode([NoahShareItem].self, from: data) else { return [] }
        return items
    }

    @discardableResult
    static func append(_ item: NoahShareItem) -> Bool {
        guard let fileURL else { return false }
        let items = ([item] + read()).prefix(limit)
        guard let data = try? JSONEncoder().encode(Array(items)) else { return false }
        do {
            try data.write(to: fileURL, options: [.atomic, .completeFileProtection])
            return true
        } catch {
            return false
        }
    }
}
