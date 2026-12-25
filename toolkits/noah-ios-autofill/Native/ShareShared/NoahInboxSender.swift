import Foundation

/// 受け取り箱へ「入れる」だけができる鍵。本人が /noah/inbox で作り、アプリに入れた時だけ端末に置く。
enum NoahInboxKey {
    private static func file() -> URL? {
        NoahShareInbox.directory()?.appendingPathComponent("inbox.key", isDirectory: false)
    }

    static func valid(_ value: String) -> Bool {
        value.range(of: "^nsk_[A-Za-z0-9_-]{32}$", options: .regularExpression) != nil
    }

    static func read() -> String? {
        guard let file = file(), let data = try? Data(contentsOf: file),
              let value = String(data: data, encoding: .utf8), valid(value) else { return nil }
        return value
    }

    /// 鍵を替えた時は、待っている物を自動では送らない。別の人の受け取り箱へ入れないため。
    static func save(_ value: String) -> Bool {
        guard valid(value), let file = file() else { return false }
        if read() != value { NoahInboxSender.holdAll() }
        return (try? Data(value.utf8).write(to: file, options: [.atomic, .completeFileProtection])) != nil
    }

    static func remove() -> Bool {
        guard let file = file() else { return false }
        NoahInboxSender.holdAll()
        guard FileManager.default.fileExists(atPath: file.path) else { return true }
        return (try? FileManager.default.removeItem(at: file)) != nil
    }
}

enum NoahInboxSendResult: Equatable {
    case sent
    /// 電波・混雑・鍵の理由。端末に残し、同じ番号で送り直す。
    case waiting(String)
    /// 受け取り箱が断った。同じ物を自動では送り直さない。
    case refused(String)
}

/// 既存の受け口 /api/noah/inbox/shortcut へ、鍵つきで 1 件送る。
enum NoahInboxSender {
    private static let endpoint = URL(string: "https://avoado.si/api/noah/inbox/shortcut")!

    static func holdAll() {
        for var item in NoahShareInbox.read() where item.waiting == true {
            item.waiting = false
            NoahShareInbox.update(item)
        }
    }

    /// 送り直しを待つ物を、古い順に送る。電波や鍵の理由で止まったら、そこで終える。
    static func resendWaiting() async {
        for item in NoahShareInbox.read().reversed() where item.waiting == true {
            if case .waiting = await send(item) { return }
        }
    }

    /// 送れたら端末から消す。送れなければ、理由をつけて端末に残す。
    static func send(_ item: NoahShareItem) async -> NoahInboxSendResult {
        let result = await post(item)
        var kept = item
        switch result {
        case .sent:
            NoahShareInbox.remove(item)
        case .waiting(let problem):
            kept.waiting = true
            kept.problem = problem
            NoahShareInbox.update(kept)
        case .refused(let problem):
            kept.waiting = false
            kept.problem = problem
            NoahShareInbox.update(kept)
        }
        return result
    }

    private static func post(_ item: NoahShareItem) async -> NoahInboxSendResult {
        guard let key = NoahInboxKey.read() else { return .refused("受け取り箱の鍵がありません。") }
        let image = NoahShareInbox.image(for: item)
        guard item.imageType == nil || image != nil else { return .refused("端末に残した画像を読めませんでした。") }

        let boundary = "noah-\(UUID().uuidString)"
        // 端末の電波が弱い時に長く待たせない秒数（候補）。
        var request = URLRequest(url: endpoint, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
        request.httpMethod = "POST"
        request.setValue("Bearer \(key)", forHTTPHeaderField: "Authorization")
        request.setValue(item.id.uuidString.lowercased(), forHTTPHeaderField: "Idempotency-Key")
        request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        let settings = URLSessionConfiguration.ephemeral
        settings.httpShouldSetCookies = false
        settings.urlCache = nil
        let session = URLSession(configuration: settings, delegate: RejectInboxRedirects(), delegateQueue: nil)
        defer { session.finishTasksAndInvalidate() }
        do {
            let (data, response) = try await session.upload(for: request, from: body(for: item, image: image, boundary: boundary))
            return result(status: (response as? HTTPURLResponse)?.statusCode ?? 0, data: data)
        } catch {
            return .waiting("電波が届かないため、端末に残しています。")
        }
    }

    static func body(for item: NoahShareItem, image: Data?, boundary: String) -> Data {
        var body = Data()
        for (name, value) in [("url", item.url), ("title", item.title), ("text", item.text ?? "")] where !value.isEmpty {
            body.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(name)\"\r\n\r\n\(value)\r\n".utf8))
        }
        if let image, let type = item.imageType {
            body.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"image\"; filename=\"image\"\r\nContent-Type: \(type)\r\n\r\n".utf8))
            body.append(image)
            body.append(Data("\r\n".utf8))
        }
        body.append(Data("--\(boundary)--\r\n".utf8))
        return body
    }

    static func result(status: Int, data: Data) -> NoahInboxSendResult {
        struct Reply: Decodable {
            let ok: Bool?
            let error: String?
        }
        let reply = try? JSONDecoder().decode(Reply.self, from: data)
        switch status {
        case 200 where reply?.ok == true:
            return .sent
        case 400, 409, 413, 415:
            return .refused(reply?.error ?? "受け取り箱に入れられませんでした。")
        case 401, 403:
            return .waiting("鍵を確認してください。Noahのアプリで入れ直せます。")
        default:
            return .waiting(reply?.error ?? "受け取り箱につながりません。端末に残しています。")
        }
    }
}

/// 鍵を、別の宛先へ渡さない。
private final class RejectInboxRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}
