import Foundation
import Observation

enum LinkFailure: LocalizedError {
    case unavailable, restart, confirm(String), limit, session, oversize, invalid
    var errorDescription: String? {
        switch self {
        case .unavailable: return "今はNoahに接続できません。しばらくしてからお試しください。"
        case .restart: return "一覧が更新されました。先頭から読み直してください。"
        case .confirm(let reason): return reason
        case .limit: return "利用枠がいっぱいです。時間をおいてもう一度お試しください。"
        case .session: return "接続を確認できません。会話を消してから再接続してください。"
        case .oversize: return "送信できる長さを超えました。文章を短くしてください。"
        case .invalid: return "返答の形式を確認できませんでした。"
        }
    }
}
struct ChatLine: Codable, Equatable { let role: String; let content: String }
struct Proposal: Decodable {
    struct Step: Decodable { let role, output: String; let agentId: String? }
    let name, summary, input, outcome, acceptance: String
    let steps: [Step]
    var outline: String {
        ([name, summary, "入力　" + input] + steps.map { $0.role + " → " + $0.output } +
         ["成果　" + outcome, "完了の条件　" + acceptance]).joined(separator:"\n")
    }
}
struct ChatAnswer: Decodable { let reply: String; let plan: Proposal?; let ownerScope: String }
struct RequestBody: Encodable {
    let id: String
    let messages: [ChatLine]
    let confirm: Bool
    let assist: Bool
    static func context(_ history: [ChatLine], prompt: String) throws -> [ChatLine] {
        guard !prompt.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty, prompt.utf16.count <= 6000 else { throw LinkFailure.oversize }
        var lines = Array(history.suffix(8)) + [ChatLine(role:"user",content:prompt)]
        while try JSONEncoder().encode(lines).count > 17_500 {
            guard lines.count > 2 else { throw LinkFailure.oversize }
            lines.removeFirst(2)
        }
        return lines
    }
}
private final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
}

actor NoahService {
    private struct SessionState: Decodable { let connected: Bool }
    private struct Scope: Decodable { let ownerScope: String; let available: Bool }
    private struct Confirmation: Decodable { let confirmationRequired: Bool; let error: String }
    private static func client(cookies: Bool) -> URLSession {
        let c = URLSessionConfiguration.ephemeral
        c.httpShouldSetCookies = cookies
        if !cookies { c.httpCookieStorage = nil }
        c.urlCache = nil
        c.requestCachePolicy = .reloadIgnoringLocalCacheData
        c.timeoutIntervalForRequest = cookies ? 65 : 20
        c.timeoutIntervalForResource = cookies ? 78 : 32
        return URLSession(configuration:c, delegate:NoRedirect(), delegateQueue:nil)
    }
    static let directory = NoahService()
    private let publicSession = client(cookies:false)
    private var chatSession = client(cookies:true)
    private var owner: String?
    private var revision = UUID()

    func page(_ query: Query, cursor: String?) async throws -> DirectoryPage {
        #if DEBUG && !PRODUCTION && targetEnvironment(simulator)
        if await MainActor.run(body: { DebugMCP.shared != nil }) { throw LinkFailure.unavailable }
        #endif
        guard query.text.utf16.count <= 200 else { throw LinkFailure.oversize }
        let (bytes, response) = try await publicSession.data(from:query.url(cursor:cursor))
        try Task.checkCancellation()
        let status = (response as? HTTPURLResponse)?.statusCode
        if status == 409 { throw LinkFailure.restart }
        guard status == 200, bytes.count < 6_000_000 else { throw LinkFailure.unavailable }
        return try JSONDecoder().decode(DirectoryPage.self,from:bytes)
    }

    private func call(_ endpoint: String, post: Bool = false, scope: String? = nil, body: Data? = nil) async throws -> Data {
        var request = URLRequest(url:NoahURL.make("/api/noah/" + endpoint))
        request.httpMethod = post ? "POST" : "GET"
        request.setValue("application/json", forHTTPHeaderField:"Accept")
        if post { request.setValue(NoahURL.origin, forHTTPHeaderField:"Origin") }
        if let body {
            request.setValue("application/json",forHTTPHeaderField:"Content-Type")
            request.httpBody = body
        }
        if let scope { request.setValue(scope, forHTTPHeaderField:"X-Rock-Owner-Scope") }
        let (bytes, response) = try await chatSession.data(for:request)
        try Task.checkCancellation()
        guard bytes.count < 2_000_000 else { throw LinkFailure.invalid }
        switch (response as? HTTPURLResponse)?.statusCode {
        case 200: return bytes
        case 429: throw LinkFailure.limit
        case 409:
            if let q = try? JSONDecoder().decode(Confirmation.self,from:bytes), q.confirmationRequired {
                throw LinkFailure.confirm(String(q.error.prefix(500)))
            }
            throw LinkFailure.session
        case 401,403: throw LinkFailure.session
        case 400,413: throw LinkFailure.oversize
        default: throw LinkFailure.unavailable
        }
    }

    func ask(_ prompt: String, history: [ChatLine], id: UUID, confirm: Bool, assist: Bool) async throws -> ChatAnswer {
        guard !assist || prompt.utf16.count <= 4500 else { throw LinkFailure.oversize }
        let rev = revision
        let messages = try RequestBody.context(history,prompt:prompt)
        let body = try JSONEncoder().encode(RequestBody(id:id.uuidString.lowercased(),messages:messages,confirm:confirm,assist:assist))
        guard body.count <= 20_000 else { throw LinkFailure.oversize }
        #if DEBUG && !PRODUCTION && targetEnvironment(simulator)
        if let mock = try await MainActor.run(body: { try DebugMCP.shared?.answer(confirmed:confirm) }) {
            return mock
        }
        #endif
        let decoder = JSONDecoder()
        if owner == nil {
            let opened = try await call("session",post:true)
            guard try decoder.decode(SessionState.self,from:opened).connected, rev == revision else { throw LinkFailure.session }
            let verified = try await call("session")
            guard try decoder.decode(SessionState.self,from:verified).connected, rev == revision else { throw LinkFailure.session }
        }
        let state = try await call("eve-chat")
        let scope = try decoder.decode(Scope.self,from:state)
        guard rev == revision, owner == nil || owner == scope.ownerScope else { throw LinkFailure.session }
        guard scope.available else { throw LinkFailure.unavailable }
        owner = scope.ownerScope
        try Task.checkCancellation()
        let result = try await call("eve-chat",post:true,scope:scope.ownerScope,body:body)
        let answer = try decoder.decode(ChatAnswer.self,from:result)
        guard rev == revision, answer.ownerScope == owner, !answer.reply.isEmpty else { throw LinkFailure.invalid }
        return answer
    }
    func forget() {
        revision = UUID()
        chatSession.invalidateAndCancel()
        chatSession = Self.client(cookies:true)
        owner = nil
    }
}

@MainActor @Observable
final class Directory {
    var cards: [Agent] = []
    var request = Query()
    var loading = false
    var examples = false
    var near = false
    var message: String?
    var cursor: String?
    private var generation = 0
    private var loaded = Query()

    private var completed: Query?
    func loadIfNeeded() async {
        if completed != request { await update() }
    }

    func update(more: Bool = false) async {
        let q = request
        if more && (loading || cursor == nil || q != loaded) { return }
        generation += 1
        let token = generation
        loading = true
        message = nil
        if !more {
            if loaded != q { cards = []; near = false; examples = false; completed = nil }
            cursor = nil
        }
        defer { if generation == token { loading = false } }
        do {
            #if DEBUG
            if ProcessInfo.processInfo.arguments.contains("-LocalCatalog") { throw LinkFailure.unavailable }
            #endif
            let page = try await NoahService.directory.page(q,cursor:more ? cursor : nil)
            guard generation == token, request == q else { return }
            var known = Set(more ? cards.map(\.key) : [])
            let fresh = page.items.filter { $0.isVisible && known.insert($0.key).inserted }
            cards = more ? cards + fresh : fresh
            near = page.near ?? false
            loaded = q
            completed = q
            cursor = page.nextCursor
            examples = false
        } catch {
            guard !Task.isCancelled, generation == token, request == q else { return }
            if case LinkFailure.oversize = error {
                message = "200文字以内で検索してください。"
            } else if case LinkFailure.restart = error {
                cursor = nil
                message = LinkFailure.restart.localizedDescription
            } else if !more && (cards.isEmpty || examples) {
                cards = Agent.examples.filter(q.matches)
                loaded = q
                completed = q
                examples = true
                message = "オフライン用の見本を表示中"
            } else {
                message = "一覧を更新できませんでした。"
            }
        }
    }
}
