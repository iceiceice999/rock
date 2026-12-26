import Foundation

// Keep the scalar allowlist and limits in sync with spoken::printableText.
struct Note {
    static let examples = [
        "25分集中して5分休憩", "3分後にお茶と通知", "左に傾けたら5分タイマー"
    ]

    let text: String
    let packets: [Data]

    init?(_ text: String) {
        let scalars = text.unicodeScalars
        guard text.utf8.count <= 144, scalars.count <= 48,
              scalars.contains(where: { $0 != " " && $0 != "　" }),
              scalars.allSatisfy({ Self.supports($0.value) }) else { return nil }
        self.text = text
        let bytes = Array(text.utf8)
        packets = stride(from: 0, to: bytes.count, by: 18).enumerated().map { index, offset in
            Data([UInt8(index), UInt8(bytes.count)] + bytes[offset..<min(offset + 18, bytes.count)])
        }
    }

    private static func supports(_ value: UInt32) -> Bool {
        switch value {
        case 32...126, 0x3000...0x301f, 0x3030...0x303f, 0x3041...0x3096,
             0x309d...0x30ff, 0x3400...0x4dbf, 0x4e00...0x9fff, 0xff01...0xff9f,
             0x2026, 0x2025, 0x2013...0x2015, 0x201c, 0x201d, 0x2018, 0x2019, 0xffe5, 0x2103:
            return true
        default: return false
        }
    }
}
