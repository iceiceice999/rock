import Foundation

let url = URL(string: "https://example.test/page")!
let item = NoahShareItem(url: url, title: "  共有した題名  ", receivedAt: Date(timeIntervalSince1970: 0))!
precondition(item.url == url.absoluteString)
precondition(item.title == "共有した題名")
precondition(NoahInboxHandoff.sharePayload(for: item)?.absoluteString == item.url)
precondition(NoahInboxHandoff.inboxURL.path == "/noah/inbox")
precondition(NoahInboxHandoff.inboxURL.query == nil)
precondition(NoahInboxHandoff.inboxURL.fragment == nil)
precondition(NoahShareItem(url: URL(string: "file:///private/page")!, title: "対象外") == nil)
let fallback = NoahShareItem(url: url, title: "", receivedAt: Date(timeIntervalSince1970: 0))!
precondition(fallback.title == "example.test")
print("Noah share item: URL/title-only filtering passed")
