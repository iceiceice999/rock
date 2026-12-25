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
precondition(NoahShareItem(url: nil, title: "題だけ") == nil)
let photo = NoahShareItem(url: nil, title: "", text: " 選んだ文\n2 行目 ", imageType: "image/png")!
precondition(photo.title == "選んだ文")
precondition(photo.text == "選んだ文\n2 行目")
precondition(NoahShareItem(url: nil, title: "", imageType: "image/png")!.title == "写真")
// 前の版の記録（文と画像の欄が無い）も読める。
let old = Data(#"{"id":"6F9619FF-8B86-D011-B42D-00C04FC964FF","url":"https://example.test/","title":"前の版","receivedAt":0}"#.utf8)
precondition(try! JSONDecoder().decode(NoahShareItem.self, from: old).waiting == nil)

let body = String(decoding: NoahInboxSender.body(for: photo, image: Data("PNG".utf8), boundary: "b"), as: UTF8.self)
precondition(!body.contains("name=\"url\""))
precondition(body.contains("name=\"text\"\r\n\r\n選んだ文\n2 行目\r\n"))
precondition(body.contains("Content-Type: image/png\r\n\r\nPNG\r\n--b--\r\n"))
precondition(NoahInboxSender.result(status: 200, data: Data(#"{"ok":true,"title":"x"}"#.utf8)) == .sent)
precondition(NoahInboxSender.result(status: 413, data: Data(#"{"ok":false,"error":"大きい"}"#.utf8)) == .refused("大きい"))
for status in [0, 200, 302, 401, 429, 503] {
    guard case .waiting = NoahInboxSender.result(status: status, data: Data()) else { fatalError("\(status)") }
}
precondition(NoahInboxKey.valid("nsk_" + String(repeating: "a", count: 32)))
precondition(!NoahInboxKey.valid("nsk_short"))
print("Noah share item: URL, text, image and resend rules passed")
