// Local registration agent. Only the owner can enter or inspect values at the terminal.
// The caller receives status, never field contents. There is no network client here.
import Foundation
import Security
import LocalAuthentication
import Darwin

enum Failure: Error { case invalid, locked, cancelled }

enum Destination: String, Codable, CaseIterable {
    case local, agentboard, coconala
    var fields: [String] {
        switch self {
        case .local, .agentboard: return ["displayName"]
        case .coconala: return ["displayName", "email"]
        }
    }
}

struct Profile: Codable {
    var revision: UUID
    var enabled: Bool
    var allowed: [Destination]
    var displayName: String
    var email: String?

    func draft(_ destination: Destination) -> [String: String]? {
        guard enabled, allowed.contains(destination) else { return nil }
        var values = ["displayName": displayName]
        if destination == .coconala {
            guard let email = email else { return nil }
            values["email"] = email
        }
        return values
    }
}

// Use the login keychain on macOS. Do not offer a fallback to a plaintext file.
struct Vault {
    let query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "si.avoado.noah.local-registration.v1",
        kSecAttrAccount as String: "local-owner",
        kSecAttrSynchronizable as String: false
    ]
    func load() throws -> Profile? {
        var params = query
        params[kSecReturnData as String] = true
        params[kSecMatchLimit as String] = kSecMatchLimitOne
        var data: CFTypeRef?
        let code = SecItemCopyMatching(params as CFDictionary, &data)
        if code == errSecItemNotFound { return nil }
        guard code == errSecSuccess, let bytes = data as? Data else { throw Failure.locked }
        return try JSONDecoder().decode(Profile.self, from: bytes)
    }
    func store(_ profile: Profile, create: Bool = false) throws {
        let data = [kSecValueData as String: try JSONEncoder().encode(profile)]
        var code = SecItemUpdate(query as CFDictionary, data as CFDictionary)
        if create && code == errSecItemNotFound {
            code = SecItemAdd(query.merging(data) { _, new in new } as CFDictionary, nil)
        }
        guard code == errSecSuccess else { throw Failure.locked }
    }
    func forget() throws {
        let code = SecItemDelete(query as CFDictionary)
        guard code == errSecSuccess || code == errSecItemNotFound else { throw Failure.locked }
    }
}

// Keep read/modify/write operations together, including across helper updates.
// Never hold this lock while the owner is answering a prompt.
func exclusive<T>(_ body: () throws -> T) throws -> T {
    let location = FileManager.default.homeDirectoryForCurrentUser
        .appendingPathComponent("Library/Application Support/Noah/registration/profile.lock")
    let fd = open(location.path, O_RDWR | O_CREAT | O_NOFOLLOW | O_CLOEXEC, 0o600)
    guard fd >= 0 else { throw Failure.locked }
    defer { close(fd) }
    guard flock(fd, LOCK_EX) == 0 else { throw Failure.locked }
    return try body()
}

func confirmedDraft(_ current: Profile?, _ revision: UUID?, _ target: Destination) -> [String:String]? {
    guard let current = current, current.revision == revision else { return nil }
    return current.draft(target)
}

func terminal(_ message: String) throws {
    guard isatty(STDIN_FILENO) == 1, isatty(STDERR_FILENO) == 1,
          tcgetpgrp(STDIN_FILENO) == getpgrp() else { throw Failure.cancelled }
    FileHandle.standardError.write(Data(message.utf8))
}

func input(_ prompt: String) throws -> String {
    try terminal(prompt)
    guard let line = readLine(), line.utf8.count <= 512 else { throw Failure.cancelled }
    let clean = line.trimmingCharacters(in: .whitespacesAndNewlines).precomposedStringWithCanonicalMapping
    guard clean.rangeOfCharacter(from: .controlCharacters) == nil,
          clean.range(of: #"(?:[0-9０-９][\s　\-－]?){12}"#, options: .regularExpression) == nil
    else { throw Failure.invalid }
    return clean
}

// Terminal access alone is insufficient to disclose an existing draft.
func authenticate() throws {
    try terminal("Macで本人確認を行います。\n")
    let context = LAContext()
    let done = DispatchSemaphore(value: 0)
    let authorized = DispatchSemaphore(value: 0)
    context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "Noahの保存情報を表示または変更します") { ok, _ in
        if ok { authorized.signal() }
        done.signal()
    }
    guard done.wait(timeout: .now() + 90) == .success, authorized.wait(timeout: .now()) == .success else { throw Failure.cancelled }
}

func setup() throws -> Profile {
    try terminal("""
    Noah 登録Agent　このMac専用
    表示名を作者登録に使います。外部向けは選んだ下書きだけです。送信しません。
    入力内容はこの画面に表示されます。個人番号、パスワード、口座、認証コードは入力しないでください。
    保存し直すと、前の情報と利用範囲は置き換わります。

    """)
    let name = try input("表示名・屋号（80文字まで）　")
    guard !name.isEmpty, name.utf16.count <= 80, !name.contains("@") else { throw Failure.invalid }
    var allowed: [Destination] = [.local]
    if try input("Agentboard用に表示名の下書きを許可しますか [y/N]　") == "y" {
        allowed.append(.agentboard)
    }
    var email: String?
    if try input("ココナラ用に表示名・メールの下書きを許可しますか [y/N]　") == "y" {
        let value = try input("連絡用メール　")
        guard value.utf16.count <= 320,
              value.range(of: #"^[^\s@]+@[^\s@]+\.[^\s@]+$"#, options: .regularExpression) != nil
        else { throw Failure.invalid }
        email = value
        allowed.append(.coconala)
    }
    guard try input("選んだ用途に繰り返し使うため、キーチェーンに保存しますか [y/N]　") == "y"
    else { throw Failure.cancelled }
    return Profile(revision: UUID(), enabled: true, allowed: allowed, displayName: name, email: email)
}

func result(_ profile: Profile?, _ destination: Destination?) -> [String: String] {
    guard let profile = profile else { return ["state": "needs_profile"] }
    guard profile.enabled else { return ["state": "paused"] }
    guard let destination = destination else { return ["state": "ready"] }
    guard let values = profile.draft(destination), Set(values.keys) == Set(destination.fields)
    else { return ["state": "not_permitted"] }
    return ["state": destination == .local ? "registered_local" : "draft_offline",
            "revision": profile.revision.uuidString]
}

#if TEST_REGISTRATION
// The fixture never accesses the user's keychain.
var sample = Profile(revision: UUID(), enabled: true, allowed: [.local, .agentboard],
                     displayName: "架空の屋号", email: "test@example.invalid")
precondition(result(nil, .local)["state"] == "needs_profile")
precondition(sample.draft(.coconala) == nil)
precondition(sample.draft(.agentboard) == ["displayName": sample.displayName])
precondition(result(sample, .local)["state"] == "registered_local")
sample.allowed.append(.coconala)
precondition(sample.draft(.coconala)?["email"] == sample.email)
precondition(result(sample, .coconala)["state"] == "draft_offline")
precondition(Set(result(sample, .coconala).keys) == ["state", "revision"])
precondition(confirmedDraft(nil, sample.revision, .local) == nil)
precondition(confirmedDraft(sample, UUID(), .local) == nil)
precondition(confirmedDraft(sample, sample.revision, .local) == sample.draft(.local))
sample.enabled = false
precondition(confirmedDraft(sample, sample.revision, .local) == nil)
precondition(sample.draft(.local) == nil && result(sample, .agentboard)["state"] == "paused")
print("registration tests passed")
#else
do {
    let vault = Vault()
    let args = Array(CommandLine.arguments.dropFirst())
    var reply: [String: String]
    if args == ["setup"] {
        try authenticate()
        let profile = try setup()
        try exclusive { try vault.store(profile, create: true) }
        reply = result(profile, nil)
    } else if args == ["pause"] {
        try terminal("このMacでの再利用を停止します。\n")
        try exclusive {
            if var profile = try vault.load() {
                profile.enabled = false
                profile.revision = UUID()
                try vault.store(profile)
            }
        }
        reply = ["state": "paused"]
    } else if args == ["forget"] {
        try authenticate()
        guard try input("保存情報を削除しますか [y/N]　") == "y" else { throw Failure.cancelled }
        try exclusive { try vault.forget() }
        reply = ["state": "forgotten"]
    } else if args == ["status"] {
        reply = result(try vault.load(), nil)
    } else if args.count == 3, args[0] == "rebind", let target = Destination(rawValue: args[1]),
              args[2].range(of: #"^[a-f0-9]{64}$"#, options: .regularExpression) != nil {
        try authenticate()
        let profile = try vault.load()
        guard profile?.draft(target) != nil,
              try input("\(target.rawValue) の成果物 \(args[2]) を現在の名義に変更しますか [y/N]　") == "y",
              let current = try vault.load(), current.revision == profile?.revision else { throw Failure.cancelled }
        reply = result(current, target)
    } else if args.count == 2, let target = Destination(rawValue: args[1]),
              ["prepare", "review"].contains(args[0]) {
        let profile = try vault.load()
        if args[0] == "review", profile?.draft(target) != nil {
            try authenticate()
            guard try input("下書きをこの画面に表示しますか [y/N]　") == "y" else { throw Failure.cancelled }
            try exclusive {
                guard let draft = confirmedDraft(try vault.load(), profile?.revision, target)
                else { throw Failure.cancelled }
                for key in target.fields {
                    try terminal("\(key)　\(draft[key] ?? "")\n")
                }
            }
        }
        reply = result(profile, target)
    } else { throw Failure.invalid }
    FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: reply))
} catch Failure.invalid {
    fputs("入力した項目と長さを確認してください。保存していません。\n", stderr)
    exit(2)
} catch Failure.cancelled {
    fputs("操作を取り消しました。本人のターミナルから操作してください。\n", stderr)
    exit(2)
} catch {
    fputs("キーチェーンを開けません。Macのロックとアクセス権を確認してください。\n", stderr)
    exit(1)
}
#endif
