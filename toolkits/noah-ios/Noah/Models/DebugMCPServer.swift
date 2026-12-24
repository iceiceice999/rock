#if DEBUG && !PRODUCTION && targetEnvironment(simulator)
import Foundation
import Network

/// One bounded HTTP/1.1 POST per connection. No file, proxy, or stream handlers.
@MainActor final class DebugMCPServer {
    static let port: UInt16 = 18765
    static let limit = 24 * 1024
    private let token: String
    private var listener: NWListener?
    private var connections: [UUID:NWConnection] = [:]
    private var dispatch: ((Data) -> Response?)?

    init(token: String) { self.token = token }

    func start(_ handle: @escaping (Data) -> Response?) {
        stop()
        let tcp = NWParameters.tcp
        tcp.requiredLocalEndpoint = .hostPort(host:"127.0.0.1",port:NWEndpoint.Port(rawValue: Self.port)!)
        guard let listener = try? NWListener(using: tcp) else { return }
        self.listener = listener
        dispatch = handle
        listener.newConnectionHandler = { [weak self, weak listener] connection in
            Task { @MainActor in
                guard let self, let listener, self.listener === listener,
                      self.connections.count < 6 else { connection.cancel(); return }
                let id = UUID()
                self.connections[id] = connection
                connection.start(queue:.main)
                self.read(id, Data())
                DispatchQueue.main.asyncAfter(deadline:.now()+5) { [weak self] in self?.close(id) }
            }
        }
        listener.start(queue:.main)
    }

    func stop() {
        listener?.cancel()
        listener = nil
        dispatch = nil
        connections.values.forEach { $0.cancel() }
        connections.removeAll()
    }

    private func close(_ id: UUID) { connections.removeValue(forKey:id)?.cancel() }

    private func read(_ id: UUID, _ partial: Data) {
        guard let connection = connections[id] else { return }
        connection.receive(minimumIncompleteLength:1, maximumLength:Self.limit + 1 - partial.count) { [weak self] chunk, _, done, error in
            Task { @MainActor in
                guard let self, self.connections[id] != nil else { return }
                guard error == nil, let chunk, !chunk.isEmpty else { self.close(id); return }
                let bytes = partial + chunk
                let response: Response
                switch self.parse(bytes) {
                case .incomplete:
                    if done { self.close(id) } else { self.read(id,bytes) }
                    return
                case .failure(let code): response = Response(status: code)
                case .request(let body): response = self.dispatch?(body) ?? Response(status:403)
                }
                connection.send(content:response.http, completion:.contentProcessed { [weak self] _ in
                    Task { @MainActor in self?.close(id) }
                })
            }
        }
    }

    struct Response {
        let status: Int
        var body = Data()
        var http: Data {
            let message = HTTPURLResponse.localizedString(forStatusCode:status)
            let text = "HTTP/1.1 \(status) \(message)\r\nContent-Type: application/json\r\nConnection: close\r\nCache-Control: no-store\r\nContent-Length: \(body.count)\r\n\r\n"
            return Data(text.utf8) + body
        }
    }

    enum Parsed: Equatable {
        case incomplete, failure(Int), request(Data)
    }

    func parse(_ bytes: Data) -> Parsed {
        guard bytes.count <= Self.limit else { return .failure(413) }
        guard let separator = bytes.range(of:Data("\r\n\r\n".utf8)) else {
            return bytes.count > 8192 ? .failure(413) : .incomplete
        }
        guard separator.upperBound <= 8192,
              let head = String(data:bytes[..<separator.lowerBound], encoding:.ascii) else { return .failure(400) }
        let lines = head.components(separatedBy:"\r\n")
        guard lines.first == "POST /mcp HTTP/1.1" else { return .failure(405) }
        var headers: [String:String] = [:]
        for line in lines.dropFirst() {
            guard let colon = line.firstIndex(of:":") else { return .failure(400) }
            let key = line[..<colon].lowercased()
            let value = line[line.index(after:colon)...].trimmingCharacters(in:.whitespaces)
            guard !key.isEmpty, !key.contains(where: \.isWhitespace), headers[key] == nil,
                  !value.contains(where: \.isNewline) else { return .failure(400) }
            headers[key] = value
        }
        let host = "127.0.0.1:\(Self.port)"
        guard headers["host"] == host, headers["origin"] == nil || headers["origin"] == "http://" + host else {
            return .failure(403)
        }
        guard headers["authorization"] == "Bearer " + token else { return .failure(401) }
        guard headers["transfer-encoding"] == nil, headers["content-encoding"] == nil,
              headers["content-type"]?.split(separator:";").first?.lowercased() == "application/json",
              let raw = headers["content-length"], raw.utf8.allSatisfy({ (48...57).contains($0) }),
              let count = Int(raw), count > 0, count <= 16384 else { return .failure(400) }
        let remaining = bytes.count - separator.upperBound
        guard remaining <= count else { return .failure(400) }
        return remaining == count ? .request(bytes.suffix(count)) : .incomplete
    }
}
#endif
