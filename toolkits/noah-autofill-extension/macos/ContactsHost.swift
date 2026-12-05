import Contacts
import Foundation

private let input = FileHandle.standardInput
private let output = FileHandle.standardOutput

private func readExactly(_ count: Int) throws -> Data? {
    var result = Data()
    while result.count < count {
        guard let chunk = try input.read(upToCount: count - result.count), !chunk.isEmpty else { return nil }
        result.append(chunk)
    }
    return result
}

private func reply(_ data: [String: Any]) throws {
    let body = try JSONSerialization.data(withJSONObject: data)
    var size = UInt32(body.count).littleEndian
    try output.write(contentsOf: withUnsafeBytes(of: &size) { Data($0) })
    try output.write(contentsOf: body)
}

private func myCard() async -> [String: Any] {
    let store = CNContactStore()
    do {
        guard try await store.requestAccess(for: .contacts) else { return ["status": "permission-denied"] }
        let keys = [
            CNContactFormatter.descriptorForRequiredKeys(for: .fullName),
            CNContactGivenNameKey as CNKeyDescriptor,
            CNContactFamilyNameKey as CNKeyDescriptor,
            CNContactPhoneticGivenNameKey as CNKeyDescriptor,
            CNContactPhoneticFamilyNameKey as CNKeyDescriptor,
            CNContactEmailAddressesKey as CNKeyDescriptor,
            CNContactPhoneNumbersKey as CNKeyDescriptor,
            CNContactPostalAddressesKey as CNKeyDescriptor,
        ]
        let card = try store.unifiedMeContactWithKeys(toFetch: keys)
        let address = card.postalAddresses.first?.value
        let street = address?.street.split(whereSeparator: \.isNewline).map(String.init) ?? []
        let email = card.emailAddresses.first?.value as String? ?? ""
        let values: [String: String] = [
            "fullName": CNContactFormatter.string(from: card, style: .fullName) ?? "",
            "familyName": card.familyName,
            "givenName": card.givenName,
            "familyNameKana": card.phoneticFamilyName,
            "givenNameKana": card.phoneticGivenName,
            "email": email,
            "phone": card.phoneNumbers.first?.value.stringValue ?? "",
            "addressLine1": street.first ?? "",
            "addressLine2": street.dropFirst().joined(separator: " "),
            "city": address?.city ?? "",
            "prefecture": address?.state ?? "",
            "postalCode": address?.postalCode ?? "",
        ]
        return ["status": "ok", "values": values.filter { !$0.value.isEmpty && $0.value.utf8.count <= 4096 }]
    } catch let error as NSError where error.domain == CNErrorDomain {
        switch error.code {
        case CNError.Code.authorizationDenied.rawValue: return ["status": "permission-denied"]
        case CNError.Code.recordDoesNotExist.rawValue: return ["status": "no-card"]
        default: return ["status": "unavailable"]
        }
    } catch {
        return ["status": "unavailable"]
    }
}

@main
struct ContactsHost {
    static func main() async throws {
        guard let allowedOrigin = Bundle.main.object(forInfoDictionaryKey: "NoahAllowedChromeOrigin") as? String,
              CommandLine.arguments.dropFirst().first == allowedOrigin else {
            try reply(["status": "invalid-origin"])
            return
        }
        guard let header = try readExactly(4) else { return }
        let size = Int(header.withUnsafeBytes { UInt32(littleEndian: $0.loadUnaligned(as: UInt32.self)) })
        guard (1...2048).contains(size), let body = try readExactly(size),
              let request = try? JSONSerialization.jsonObject(with: body) as? [String: String],
              request == ["type": "read-my-card"] else {
            try reply(["status": "invalid-request"])
            return
        }
        try await reply(myCard())
    }
}
