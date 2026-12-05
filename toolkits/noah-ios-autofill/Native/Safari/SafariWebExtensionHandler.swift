import Foundation
import SafariServices

final class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {
    func beginRequest(with context: NSExtensionContext) {
        let item = context.inputItems.first as? NSExtensionItem
        let message = item?.userInfo?[SFExtensionMessageKey] as? [String: Any]
        let profile = item?.userInfo?[SFExtensionProfileKey] as? UUID
        let type = message?["type"] as? String
        let token = message?["token"] as? String
        let expiresAt = message?["expiresAt"] as? Double

        Task {
            let payload: [String: Any]
            do {
                let connection = CompanionAccess.connection()
                let connectedHere = connection?.safariProfile == profile && connection != nil
                switch type {
                case "status":
                    payload = ["ok": true, "connected": connectedHere]
                case "connect":
                    guard let token, let expiresAt else { throw ConnectionError.expired }
                    try await CompanionAccess.connect(CompanionConnection(token: token, expiresAt: expiresAt, safariProfile: profile))
                    payload = ["ok": true]
                case "disconnect":
                    guard connectedHere else { throw ConnectionError.expired }
                    try CompanionAccess.disconnect()
                    payload = ["ok": true]
                case "read":
                    guard connectedHere, let connection else { throw ConnectionError.expired }
                    let contact = try await CompanionAccess.verifiedContact(expected: connection)
                    payload = ["ok": true, "fields": contact.values]
                default:
                    payload = ["ok": false]
                }
            } catch {
                payload = ["ok": false]
            }
            let response = NSExtensionItem()
            response.userInfo = [SFExtensionMessageKey: payload]
            context.completeRequest(returningItems: [response], completionHandler: nil)
        }
    }
}
