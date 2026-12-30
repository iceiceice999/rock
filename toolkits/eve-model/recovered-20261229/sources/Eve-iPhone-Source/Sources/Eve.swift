import SwiftUI
import UniformTypeIdentifiers
import CryptoKit

private struct Issue: LocalizedError {
    let errorDescription: String?
    init(_ message: String) { errorDescription = message }
}

private struct Plan: Decodable, Sendable {
    struct Member: Decodable, Sendable {
        let role, goal, needs, expect, keyword, work: String
        let quote: Bool
        var dependency: String {
            ["request": "依頼文", "previous": "直前の成果", "all": "先行全員の成果"][needs] ?? ""
        }
        var category: String {
            ["design": "設計", "code": "実装", "search": "調査", "write": "執筆", "chores": "整理"][work] ?? ""
        }
    }
    let agents: [Member]
    func valid(for query: String) -> Bool {
        var roles = Set<String>()
        guard (1...6).contains(agents.count), agents.first?.needs == "request" else { return false }
        for m in agents {
            let fields = [m.role, m.goal, m.expect, m.category, m.dependency]
            guard fields.allSatisfy({ !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }),
                  roles.insert(m.role.trimmingCharacters(in: .whitespacesAndNewlines)).inserted,
                  m.keyword.isEmpty || query.contains(m.keyword),
                  !m.quote || (m.work != "search" && !m.keyword.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            else { return false }
        }
        return true
    }
}

// Serialized work off the main actor. Only model weights are persisted.
private actor Engine {
    static let shared = Engine()
    private let fm = FileManager.default
    private let maxSize = 1_500_000_000
    private func folder() throws -> URL {
        var directory = try fm.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                    appropriateFor: nil, create: true).appendingPathComponent("LocalModel")
        try fm.createDirectory(at: directory, withIntermediateDirectories: true)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try directory.setResourceValues(values)
        return directory
    }
    private func digest(_ file: URL, copyingTo destination: FileHandle? = nil) throws -> String {
        let input = try FileHandle(forReadingFrom: file)
        defer { try? input.close() }
        let invalid = Issue("このファイルは対象外です。自分で作成した Qwen3.5-0.8B の GGUF を選択してください。")
        var hash = SHA256()
        var size = 0
        while let chunk = try input.read(upToCount: 1 << 20), !chunk.isEmpty {
            if size == 0 && !chunk.starts(with: Data("GGUF".utf8)) { throw invalid }
            size += chunk.count
            guard size <= maxSize else { throw invalid }
            hash.update(data: chunk)
            try destination?.write(contentsOf: chunk)
        }
        guard size >= 100_000_000 else { throw invalid }
        return hash.finalize().map { String(format: "%02x", $0) }.joined()
    }
    func stage(_ file: URL) throws -> String {
        let access = file.startAccessingSecurityScopedResource()
        defer { if access { file.stopAccessingSecurityScopedResource() } }
        guard file.pathExtension.lowercased() == "gguf",
              try file.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile == true
        else { throw Issue("拡張子 .gguf のファイルを選択してください。") }
        let temp = try folder().appendingPathComponent("import.tmp")
        if fm.fileExists(atPath: temp.path) { try fm.removeItem(at: temp) }
        guard fm.createFile(atPath: temp.path, contents: nil, attributes: [.protectionKey: FileProtectionType.complete])
        else { throw Issue("本体の空き容量を確認してください。") }
        do {
            let destination = try FileHandle(forWritingTo: temp)
            defer { try? destination.close() }
            let key = try digest(file, copyingTo: destination)
            try destination.synchronize()
            return key
        } catch {
            try? fm.removeItem(at: temp)
            throw error
        }
    }
    func restore() throws -> String? {
        let dir = try folder()
        try? fm.removeItem(at: dir.appendingPathComponent("import.tmp"))
        let model = dir.appendingPathComponent("eve.gguf")
        guard fm.fileExists(atPath: model.path) else { return nil }
        return try digest(model)
    }
    func accept(_ key: String, importing: Bool) throws {
        let dir = try folder()
        let model = dir.appendingPathComponent("eve.gguf")
        let staged = importing ? dir.appendingPathComponent("import.tmp") : model
        guard try digest(staged) == key else { throw Issue("モデルが変更されました。再選択してください。") }
        if importing {
            if fm.fileExists(atPath: model.path) { _ = try fm.replaceItemAt(model, withItemAt: staged) }
            else { try fm.moveItem(at: staged, to: model) }
        }
    }
    func discard(onlyPending: Bool) throws {
        let dir = try folder()
        if onlyPending { try fm.removeItem(at: dir.appendingPathComponent("import.tmp")) }
        else { try fm.removeItem(at: dir) }
    }
    func design(_ query: String, key: String) throws -> Plan {
        let file = try folder().appendingPathComponent("eve.gguf")
        guard try digest(file) == key else { throw Issue("承認したモデルと一致しません。再選択してください。") }
        guard let resource = Bundle.main.url(forResource: "design_system", withExtension: "txt")
        else { throw Issue("設計用の指示ファイルが見つかりません。") }
        let system = try String(contentsOf: resource, encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines)
        let prompt = "<|im_start|>system\n\(system)<|im_end|>\n<|im_start|>user\n\(query)<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n"
        var response = [CChar](repeating: 0, count: 65536)
        let capacity = Int32(response.count)
        let status = eve_plan(file.path, prompt, &response, capacity)
        switch status {
        case 0: break
        case 1: throw Issue("モデルを読み込めません。Qwen3.5-0.8B の量子化済み GGUF を確認してください。")
        case 2: throw Issue("依頼が長すぎます。要点に絞ってください。")
        case 4: throw Issue("設計が長くなりました。依頼を分けてください。")
        case 5: throw Issue("中止しました。")
        default: throw Issue("推論に失敗しました。メモリの空きとモデルを確認してください。")
        }
        guard let json = String(validatingUTF8: response),
              let plan = try? JSONDecoder().decode(Plan.self, from: Data(json.utf8)), plan.valid(for: query)
        else { throw Issue("出力が設計ルールに合いませんでした。依頼を言い換えてください。") }
        return plan
    }
}

@main struct EveApp: App {
    var body: some Scene { WindowGroup { Planner() } }
}

private struct Planner: View {
    @State private var query = ""
    @State private var plan: Plan?
    @State private var key: String?
    @State private var pending = ""
    @State private var importing = false
    @State private var showConsent = false
    @State private var showPicker = false
    @State private var confirmRemove = false
    @State private var started = false
    @State private var busy = true
    @State private var planning = false
    @State private var message = "確認中…"
    @Environment(\.scenePhase) private var phase
    @FocusState private var editing: Bool

    private func run(_ status: String, _ operation: @escaping @MainActor () async throws -> Void) {
        busy = true
        message = status
        Task { @MainActor in
            defer { busy = false; planning = false }
            do { try await operation(); message = "" }
            catch { message = error.localizedDescription }
        }
    }
    private func generate() {
        editing = false
        plan = nil
        let user = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let digest = key, !user.isEmpty else { return }
        guard !user.contains("<|"), !user.contains("\0"), user.utf8.count <= 8000
        else { message = "制御記号を除き、依頼を短くしてください。"; return }
        eve_reset()
        planning = true
        run("iPhoneで設計中…") {
            plan = try await Engine.shared.design(user, key: digest)
        }
    }
    var body: some View {
        NavigationStack {
            List {
                if ProcessInfo.processInfo.physicalMemory < 3_000_000_000 {
                    Section {
                        Text("メモリの少ない機種です。推論中に終了する可能性があります。まず短い依頼を1件だけ試してください。")
                            .font(.callout)
                    }
                }
                Section("端末内モデル") {
                    if let digest = key {
                        Label("承認済み  \(digest.prefix(12))…", systemImage: "lock.fill")
                        Button("本体のモデルを削除", role: .destructive) { confirmRemove = true }
                    }
                    Button("ファイルからGGUFを選択") { showPicker = true }
                }.disabled(busy)
                Section {
                    TextField("どんな仕事を分担しますか？", text: $query, axis: .vertical)
                        .lineLimit(3...8).focused($editing).autocorrectionDisabled()
                        .disabled(busy).onChange(of: query) { _ in plan = nil }
                    Button("分担を設計", action: generate)
                        .disabled(busy || key == nil || query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    Button("入力と結果を消去") { query = ""; plan = nil; message = "" }.disabled(busy)
                } footer: {
                    Text("設計案だけを生成します。作業の実行や外部への送信は行いません。")
                }
                if !message.isEmpty {
                    HStack { if busy { ProgressView() }; Text(message) }
                }
                if planning { Button("中止", role: .cancel) { eve_cancel() } }
                if let plan {
                    ForEach(plan.agents, id: \.role) { member in
                        Section(member.role) {
                            Text(member.goal)
                            Text("完了条件　\(member.expect)")
                            if !member.keyword.isEmpty { Text("必須語　\(member.keyword)\(member.quote ? "（引用）" : "")") }
                            Text("\(member.category)  ·  入力は\(member.dependency)").foregroundStyle(.secondary)
                        }
                    }
                }
            }
            .navigationTitle("Eve  ·  設計")
            .scrollDismissesKeyboard(.immediately)
            .fileImporter(isPresented: $showPicker, allowedContentTypes: [.data]) { result in
                run("モデルを本体へコピー中…") {
                    pending = try await Engine.shared.stage(result.get())
                    importing = true
                    showConsent = true
                }
            }
            .alert("このモデルの利用確認", isPresented: $showConsent) {
                Button("18歳以上で同意して使う") {
                    run("照合中…") {
                        try await Engine.shared.accept(pending, importing: importing)
                        key = pending
                        plan = nil
                    }
                }
                Button("今回は使わない", role: .cancel) {
                    if importing { run("削除中…") { try await Engine.shared.discard(onlyPending: true) } }
                }
            } message: {
                Text("出力に不適切な内容や誤りが含まれる場合があります。自分で作成し、利用条件を確認したモデルだけを選んでください。下のSHA-256を作成時の値と照合し、この版を本体で使うことに同意しますか？\n\n\(pending)")
            }
            .confirmationDialog("端末内のコピーを削除しますか？", isPresented: $confirmRemove) {
                Button("削除", role: .destructive) {
                    run("削除中…") {
                        try await Engine.shared.discard(onlyPending: false)
                        key = nil; query = ""; plan = nil
                    }
                }
            }
            .onAppear {
                guard !started else { return }
                started = true
                run("確認中…") {
                    let restored = try await Engine.shared.restore()
                    if let previous = restored {
                        pending = previous; importing = false; showConsent = true
                    }
                }
            }
        }
        .overlay { if phase != .active { Color(.systemBackground).ignoresSafeArea() } }
        .onChange(of: phase) { if $0 == .background && planning { eve_cancel() } }
    }
}
