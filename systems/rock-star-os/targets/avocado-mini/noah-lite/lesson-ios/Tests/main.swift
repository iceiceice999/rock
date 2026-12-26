import Foundation

var fixtures = Data()
func roundTrip(_ text: String) {
    guard let note = Note(text) else { fatalError("valid input rejected") }
    let count = text.utf8.count
    precondition(note.packets.count == (count + 17) / 18)
    fixtures.append(UInt8(count))
    fixtures.append(contentsOf: text.utf8)
    var out = Data()
    for (index, frame) in note.packets.enumerated() {
        precondition(frame.count == min(18, count - out.count) + 2)
        precondition(frame[0] == index && frame[1] == count)
        fixtures.append(UInt8(frame.count))
        fixtures.append(frame)
        out.append(frame.dropFirst(2))
    }
    precondition(Array(out) == Array(text.utf8))
}

for text in Note.examples {
    roundTrip(text)
}
for count in 1...48 {
    roundTrip(String(repeating: "あ", count: count))
    roundTrip(String(repeating: "a", count: count))
    roundTrip("1" + String(repeating: "分", count: count - 1))
}
for text in ["", " 　", "a\u{0}b", "a\r", "a\nb", "a\u{202e}b", "🎤", String(repeating: "a", count: 49),
             String(repeating: "あ", count: 49)] {
    precondition(Note(text) == nil)
}
FileHandle.standardOutput.write(fixtures)
