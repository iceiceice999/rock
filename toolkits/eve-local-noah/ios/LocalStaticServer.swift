import Foundation
import Network

/// A tiny HTTP/1.1 server bound to the loopback interface.
///
/// WKWebView treats localhost as a secure context, so the existing PWA service
/// worker and ES module/WASM loading keep working without granting the app
/// access to the user's network. Only files copied into WebAssets are served.
final class LocalStaticServer {
    // A fixed loopback port keeps the WKWebView origin (and therefore its
    // IndexedDB model/history) stable across app launches. We intentionally do
    // not fall back to a random port: if another process owns this port, the
    // app fails closed instead of silently creating a second origin.
    static let port: UInt16 = 42173

    enum ServerError: LocalizedError {
        case failedToCreateListener
        case failedToStart(String)
        case missingPort

        var errorDescription: String? {
            switch self {
            case .failedToCreateListener: return "ローカルサーバーを作成できませんでした。"
            case .failedToStart(let message): return "ローカルサーバーを開始できませんでした: \(message)"
            case .missingPort: return "ローカルサーバーのポートを取得できませんでした。"
            }
        }
    }

    private let root: URL
    private let queue = DispatchQueue(label: "si.avoado.eve.noah.local-http")
    private var listener: NWListener?
    private let headerTerminator = Data([13, 10, 13, 10])
    private let maxHeaderBytes = 64 * 1024

    private(set) var port: UInt16?

    init(root: URL) {
        self.root = root.standardizedFileURL
    }

    func start(completion: @escaping (Result<UInt16, Error>) -> Void) {
        let parameters = NWParameters.tcp
        // Do not bind to Wi-Fi, cellular, or any other externally reachable
        // interface. The WebView is the only intended client.
        parameters.requiredInterfaceType = .loopback
        parameters.allowLocalEndpointReuse = true

        guard let listener = try? NWListener(using: parameters, on: NWEndpoint.Port(rawValue: Self.port)!) else {
            completion(.failure(ServerError.failedToCreateListener))
            return
        }
        self.listener = listener
        var completed = false
        let finish: (Result<UInt16, Error>) -> Void = { result in
            guard !completed else { return }
            completed = true
            completion(result)
        }
        listener.stateUpdateHandler = { [weak self] state in
            switch state {
            case .ready:
                guard let port = listener.port?.rawValue, port == Self.port else {
                    finish(.failure(ServerError.missingPort))
                    return
                }
                self?.port = port
                finish(.success(port))
            case .failed(let error):
                self?.listener = nil
                finish(.failure(ServerError.failedToStart(error.localizedDescription)))
            case .cancelled:
                if !completed {
                    finish(.failure(ServerError.failedToStart("キャンセルされました。")))
                }
            default:
                break
            }
        }
        listener.newConnectionHandler = { [weak self] connection in
            self?.handle(connection)
        }
        listener.start(queue: queue)
    }

    func stop() {
        listener?.cancel()
        listener = nil
        port = nil
    }

    deinit {
        stop()
    }

    private func handle(_ connection: NWConnection) {
        connection.start(queue: queue)
        receiveHeader(on: connection, buffered: Data())
    }

    private func receiveHeader(on connection: NWConnection, buffered: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: maxHeaderBytes) { [weak self] data, _, isComplete, error in
            var bytes = buffered
            if let data { bytes.append(data) }
            if let end = bytes.range(of: self?.headerTerminator ?? Data([13, 10, 13, 10])) {
                let header = Data(bytes[..<end.lowerBound])
                self?.respond(to: connection, header: header)
            } else if isComplete || error != nil || bytes.count >= self?.maxHeaderBytes ?? 0 {
                connection.cancel()
            } else {
                self?.receiveHeader(on: connection, buffered: bytes)
            }
        }
    }

    private func respond(to connection: NWConnection, header: Data) {
        guard let request = String(data: header, encoding: .utf8),
              let firstLine = request.split(separator: "\r\n", maxSplits: 1, omittingEmptySubsequences: true).first else {
            send(status: "400 Bad Request", body: Data(), contentType: "text/plain; charset=utf-8", to: connection)
            return
        }
        let fields = firstLine.split(separator: " ", maxSplits: 2, omittingEmptySubsequences: true)
        guard fields.count == 3 else {
            send(status: "400 Bad Request", body: Data(), contentType: "text/plain; charset=utf-8", to: connection)
            return
        }
        let method = String(fields[0])
        guard method == "GET" || method == "HEAD" else {
            send(status: "405 Method Not Allowed", body: Data(), contentType: "text/plain; charset=utf-8", to: connection)
            return
        }

        let target = String(fields[1]).split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false).first.map(String.init) ?? "/"
        guard let decoded = target.removingPercentEncoding,
              decoded.hasPrefix("/"),
              !decoded.contains("\\"),
              !decoded.split(separator: "/").contains(where: { $0 == ".." || $0 == "." }) else {
            send(status: "403 Forbidden", body: Data(), contentType: "text/plain; charset=utf-8", to: connection)
            return
        }
        let relative = String(decoded.dropFirst())
        let name = relative.isEmpty ? "index.html" : relative
        let candidate = root.appendingPathComponent(name).standardizedFileURL
        guard candidate.path.hasPrefix(root.path + "/") else {
            send(status: "403 Forbidden", body: Data(), contentType: "text/plain; charset=utf-8", to: connection)
            return
        }
        guard let body = try? Data(contentsOf: candidate) else {
            send(status: "404 Not Found", body: Data(), contentType: "text/plain; charset=utf-8", to: connection)
            return
        }
        let contentType = Self.contentType(for: candidate.pathExtension)
        send(status: "200 OK", body: method == "HEAD" ? Data() : body, contentType: contentType, length: body.count, to: connection)
    }

    private func send(status: String, body: Data, contentType: String, length: Int? = nil, to connection: NWConnection) {
        let actualLength = length ?? body.count
        var response = Data("HTTP/1.1 \(status)\r\nContent-Type: \(contentType)\r\nContent-Length: \(actualLength)\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n".utf8)
        response.append(body)
        connection.send(content: response, completion: .contentProcessed { _ in
            connection.cancel()
        })
    }

    private static func contentType(for extensionName: String) -> String {
        switch extensionName.lowercased() {
        case "html": return "text/html; charset=utf-8"
        case "js": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "wasm": return "application/wasm"
        case "webmanifest": return "application/manifest+json"
        case "json": return "application/json; charset=utf-8"
        case "svg": return "image/svg+xml"
        case "txt": return "text/plain; charset=utf-8"
        default: return "application/octet-stream"
        }
    }
}
