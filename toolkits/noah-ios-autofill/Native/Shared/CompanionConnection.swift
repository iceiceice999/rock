import Foundation

struct CompanionConnection: Codable, Equatable {
    let token: String
    let expiresAt: Double
    let safariProfile: UUID?

    var active: Bool {
        expiresAt.isFinite && expiresAt > Date().timeIntervalSince1970 * 1000
    }
}

enum ContactField: String, CaseIterable {
    case name, address, email, phone

    var title: String {
        switch self {
        case .name: "氏名"
        case .address: "住所"
        case .email: "メール"
        case .phone: "電話番号"
        }
    }
}

struct CompanionContact: Decodable {
    let fields: [String: String]
    let characterId: String?

    var values: [String: String] {
        Dictionary(uniqueKeysWithValues: ContactField.allCases.compactMap { field in
            guard let value = fields[field.rawValue], !value.isEmpty else { return nil }
            return (field.rawValue, value)
        })
    }

    var companionName: String {
        switch characterId {
        case "tora": "トラ"
        case "mugi": "ムギ"
        case "sora": "ソラ"
        default: "Noahの相棒"
        }
    }
}

enum ConnectionError: Error {
    case unavailable, expired, denied
}

enum CompanionAccess {
    private static let group = "group.si.avoado.noah.autofill"
    static let companionURL = URL(string: "https://avoado.si/aries?from=companion")!
    private static let endpoint = URL(string: "https://avoado.si/api/noah/profile?view=companion-device")!

    private static func file() throws -> URL {
        guard let directory = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) else {
            throw ConnectionError.unavailable
        }
        return directory.appendingPathComponent("CompanionAutoFill", isDirectory: true)
            .appendingPathComponent("companion-connection.json", isDirectory: false)
    }

    static func connection() -> CompanionConnection? {
        guard let url = try? file(), let data = try? Data(contentsOf: url),
              let connection = try? JSONDecoder().decode(CompanionConnection.self, from: data),
              connection.active else { return nil }
        return connection
    }

    static func connect(_ connection: CompanionConnection) async throws {
        let previous = self.connection()
        _ = try await contact(using: connection)
        guard self.connection() == previous else { throw ConnectionError.expired }
        let destination = try file()
        var directory = destination.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        var attributes = URLResourceValues()
        attributes.isExcludedFromBackup = true
        try directory.setResourceValues(attributes)
        let data = try JSONEncoder().encode(connection)
        try data.write(to: destination, options: [.atomic, .completeFileProtection])
    }

    static func disconnect() throws {
        let url = try file()
        do {
            try FileManager.default.removeItem(at: url)
        } catch let error as CocoaError where error.code == .fileNoSuchFile {
            return
        }
    }

    static func contact() async throws -> CompanionContact {
        guard let current = connection() else { throw ConnectionError.expired }
        return try await verifiedContact(expected: current)
    }

    static func verifiedContact(expected current: CompanionConnection) async throws -> CompanionContact {
        guard connection() == current else { throw ConnectionError.expired }
        let contact = try await contact(using: current)
        guard connection() == current else { throw ConnectionError.expired }
        return contact
    }

    private static func contact(using connection: CompanionConnection) async throws -> CompanionContact {
        let prefix = "af1."
        guard connection.active, connection.token.hasPrefix(prefix),
              connection.token.utf8.count <= 4100,
              connection.token.dropFirst(prefix.count).allSatisfy({ letter in
                  letter.isASCII && (letter.isLetter || letter.isNumber || letter == "-" || letter == "_")
              }) else { throw ConnectionError.expired }

        var request = URLRequest(url: endpoint, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 8)
        request.setValue("Bearer \(connection.token)", forHTTPHeaderField: "Authorization")
        let settings = URLSessionConfiguration.ephemeral
        settings.httpShouldSetCookies = false
        settings.urlCache = nil
        let session = URLSession(configuration: settings, delegate: RejectRedirects(), delegateQueue: nil)
        defer { session.finishTasksAndInvalidate() }
        let (data, response) = try await session.data(for: request)
        guard let status = (response as? HTTPURLResponse)?.statusCode else { throw ConnectionError.unavailable }
        switch status {
        case 200:
            return try JSONDecoder().decode(CompanionContact.self, from: data)
        case 401, 403: throw ConnectionError.denied
        default: throw ConnectionError.unavailable
        }
    }
}

private final class RejectRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}
