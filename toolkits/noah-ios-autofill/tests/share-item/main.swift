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

// 鍵を替えた後は、前の鍵の物を新しい鍵で送らない。
let firstKey = "nsk_" + String(repeating: "a", count: 32)
let secondKey = "nsk_" + String(repeating: "b", count: 32)
precondition(NoahInboxKey.mark(firstKey) == NoahInboxKey.mark(firstKey))
precondition(NoahInboxKey.mark(firstKey) != NoahInboxKey.mark(secondKey))
precondition(NoahInboxKey.mark(firstKey).count == 16)
var queued = item
precondition(!queued.mayResend(with: firstKey))
queued.wait(for: firstKey)
precondition(queued.mayResend(with: firstKey))
precondition(!queued.mayResend(with: secondKey))
// 端末に書いて読み直しても同じ。鍵そのものは書かない。
let stored = try! JSONEncoder().encode(queued)
precondition(!String(decoding: stored, as: UTF8.self).contains(firstKey))
let restored = try! JSONDecoder().decode(NoahShareItem.self, from: stored)
precondition(restored.mayResend(with: firstKey) && !restored.mayResend(with: secondKey))
// 待ちを外した物は、同じ鍵でも自動では送らない。
queued.hold()
precondition(!queued.mayResend(with: firstKey))
// 指紋の無い待ちの記録は、どの鍵の物か分からないので送らない。
var unmarked = item
unmarked.waiting = true
precondition(!unmarked.mayResend(with: firstKey))
// 送っている間に鍵が替わった時は、失敗しても待ちに戻さない。今の鍵が読めない時は、待ちのまま残す。
let failed = NoahInboxSendResult.waiting("電波")
precondition(NoahInboxSender.settle(failed, sentWith: firstKey, current: firstKey) == failed)
guard case .refused = NoahInboxSender.settle(failed, sentWith: firstKey, current: secondKey) else { fatalError("key changed") }
precondition(NoahInboxSender.settle(failed, sentWith: firstKey, current: nil) == failed)
for current in [secondKey, nil] {
    precondition(NoahInboxSender.settle(.sent, sentWith: firstKey, current: current) == .sent)
}
print("Noah share item: URL, text, image and resend rules passed")
