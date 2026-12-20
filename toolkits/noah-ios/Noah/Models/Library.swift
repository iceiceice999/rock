import SwiftUI

@MainActor @Observable
final class Shelf {
    private struct Values: Codable {
        var saved = [Agent]()
        var hidden = [String]()
        var recent = [Agent]()
    }
    private var data = Values()
    private let file: URL
    var failure = false
    private var protectedRead = false
    init(file: URL = URL.applicationSupportDirectory.appending(path:"Noah-Shelf.json")) {
        self.file = file
        if FileManager.default.fileExists(atPath:file.path) {
            do { data = try JSONDecoder().decode(Values.self, from: Data(contentsOf:file)) }
            catch { protectedRead = true; failure = true }
        }
    }
    var saved: [Agent] { data.saved.filter(visible) }
    var recent: [Agent] { data.recent.filter(visible) }
    var hiddenCount: Int { data.hidden.count }
    func contains(_ a: Agent) -> Bool { data.saved.contains { $0.key == a.key } }
    func visible(_ a: Agent) -> Bool { !data.hidden.contains(a.key) && a.isVisible }
    func toggle(_ a: Agent) {
        var next = data
        if contains(a) { next.saved.removeAll { $0.key == a.key } }
        else { next.hidden.removeAll { $0 == a.key }; next.saved.insert(a,at:0) }
        save(next)
    }
    func viewed(_ a: Agent) {
        guard visible(a) else { return }
        var next = data
        next.recent.removeAll { $0.key == a.key }
        next.recent.insert(a,at:0)
        next.recent = Array(next.recent.prefix(30))
        save(next)
    }
    func hide(_ a: Agent) {
        var next = data
        next.hidden.append(a.key)
        next.saved.removeAll { $0.key == a.key }
        next.recent.removeAll { $0.key == a.key }
        save(next)
    }
    func clearHistory() { var next = data; next.recent = []; save(next) }
    func unhide() { var next = data; next.hidden = []; save(next) }
    func erase() { save(Values(), replacing:true) }
    @discardableResult private func save(_ next: Values, replacing: Bool = false) -> Bool {
        if protectedRead && !replacing { failure = true; return false }
        do {
            try FileManager.default.createDirectory(at:file.deletingLastPathComponent(),withIntermediateDirectories:true)
            try JSONEncoder().encode(next).write(to:file,options:[.atomic,.completeFileProtection])
            data = next
            protectedRead = false
            failure = false
            var local = file
            var options = URLResourceValues()
            options.isExcludedFromBackup = true
            try? local.setResourceValues(options)
            return true
        } catch { failure = true; return false }
    }
}
