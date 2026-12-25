import UIKit
import UniformTypeIdentifiers

final class ShareViewController: UIViewController {
    private let message = UILabel()
    private let close = UIButton(type: .system)

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        message.numberOfLines = 0
        message.textAlignment = .center
        close.setTitle("閉じる", for: .normal)
        close.addTarget(self, action: #selector(closeExtension), for: .touchUpInside)
        let stack = UIStackView(arrangedSubviews: [message, close])
        stack.axis = .vertical
        stack.spacing = 16
        stack.alignment = .fill
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 24),
            stack.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -24),
            stack.centerYAnchor.constraint(equalTo: view.safeAreaLayoutGuide.centerYAnchor),
            close.heightAnchor.constraint(greaterThanOrEqualToConstant: 44),
        ])
        receive()
    }

    private func receive() {
        guard let extensionItem = extensionContext?.inputItems.first as? NSExtensionItem else {
            showUnsupported()
            return
        }
        message.text = "受け取っています…"
        Task { @MainActor in
            do {
                try await store(extensionItem)
            } catch ShareError.imageTooLarge {
                showUnsupported("画像が大きすぎます。8MB以下の画像を選んでください。")
            } catch {
                showUnsupported("共有した物を読めませんでした。もう一度試してください。")
            }
        }
    }

    private func store(_ extensionItem: NSExtensionItem) async throws {
        let providers = extensionItem.attachments ?? []
        let image = try await Self.image(from: providers)
        var url = try await Self.webURL(from: providers)
        var text = try await Self.text(from: providers)
        if url == nil, let shared = URL(string: text), ["http", "https"].contains(shared.scheme?.lowercased() ?? "") {
            url = shared
            text = ""
        }
        let title = extensionItem.attributedTitle?.string ?? ""
        let caption = extensionItem.attributedContentText?.string ?? ""
        if text.isEmpty, caption != title, caption != url?.absoluteString { text = caption }
        guard var item = NoahShareItem(url: url, title: title, text: text, imageType: image?.type) else {
            showUnsupported()
            return
        }
        let savedKey = NoahInboxKey.read()
        // 送る前に端末へ残す。送っている間に閉じられても、同じ番号で送り直せる。
        if let savedKey { item.wait(for: savedKey) }
        guard NoahShareInbox.append(item, image: image?.data) else {
            showUnsupported("Noahの共有領域に保存できませんでした。Noahのアプリを開いて、もう一度試してください。")
            return
        }
        guard let key = savedKey else {
            message.text = "端末のNoahに渡しました。\nNoahのアプリを開くと見えます。"
            return
        }
        message.text = "受け取り箱に入れています…"
        switch await NoahInboxSender.send(item, key: key) {
        case .sent:
            message.text = "受け取り箱に入れました。"
        case .waiting(let problem):
            message.text = "\(problem)\nNoahのアプリを開いた時に送り直します。"
        case .refused(let problem):
            message.text = "受け取り箱に入れられませんでした。\n\(problem)"
        }
    }

    private enum ShareError: Error { case unreadable, imageTooLarge }

    /// 受け取り箱が受ける 4 種類は、そのまま渡す。ほかの画像は JPEG に直す。
    private nonisolated static func image(from providers: [NSItemProvider]) async throws -> (data: Data, type: String)? {
        let types: [(UTType, String)] = [(.jpeg, "image/jpeg"), (.png, "image/png"), (.heic, "image/heic"), (.webP, "image/webp")]
        guard let provider = providers.first(where: { $0.hasItemConformingToTypeIdentifier(UTType.image.identifier) }) else { return nil }
        let data: Data
        let type: String
        if let match = types.first(where: { provider.hasItemConformingToTypeIdentifier($0.0.identifier) }) {
            data = try await file(from: provider, type: match.0)
            type = match.1
        } else {
            data = try await jpeg(from: provider)
            type = "image/jpeg"
        }
        guard data.count <= NoahShareInbox.imageMaxBytes else { throw ShareError.imageTooLarge }
        return (data, type)
    }

    private nonisolated static func file(from provider: NSItemProvider, type: UTType) async throws -> Data {
        try await withCheckedThrowingContinuation { continuation in
            _ = provider.loadFileRepresentation(forTypeIdentifier: type.identifier) { file, error in
                // このファイルは、この処理の間だけ読める。大きすぎる物は、読み込む前に断る。
                guard let file, error == nil,
                      let size = try? file.resourceValues(forKeys: [.fileSizeKey]).fileSize else {
                    continuation.resume(throwing: error ?? ShareError.unreadable)
                    return
                }
                guard size <= NoahShareInbox.imageMaxBytes else {
                    continuation.resume(throwing: ShareError.imageTooLarge)
                    return
                }
                continuation.resume(with: Result { try Data(contentsOf: file) })
            }
        }
    }

    private nonisolated static func jpeg(from provider: NSItemProvider) async throws -> Data {
        guard provider.canLoadObject(ofClass: UIImage.self) else { throw ShareError.unreadable }
        return try await withCheckedThrowingContinuation { continuation in
            _ = provider.loadObject(ofClass: UIImage.self) { value, error in
                // 画質の値は候補。
                guard let data = (value as? UIImage)?.jpegData(compressionQuality: 0.9) else {
                    continuation.resume(throwing: error ?? ShareError.unreadable)
                    return
                }
                continuation.resume(returning: data)
            }
        }
    }

    /// 画像の置き場所（file://）は URL として扱わない。
    private nonisolated static func webURL(from providers: [NSItemProvider]) async throws -> URL? {
        for provider in providers where provider.hasItemConformingToTypeIdentifier(UTType.url.identifier)
            && !provider.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) {
            let value = try await string(from: provider, type: .url)
            if let url = URL(string: value), ["http", "https"].contains(url.scheme?.lowercased() ?? "") { return url }
        }
        return nil
    }

    private nonisolated static func text(from providers: [NSItemProvider]) async throws -> String {
        guard let provider = providers.first(where: {
            $0.hasItemConformingToTypeIdentifier(UTType.plainText.identifier)
                && !$0.hasItemConformingToTypeIdentifier(UTType.url.identifier)
        }) else { return "" }
        return try await string(from: provider, type: .plainText).trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private nonisolated static func string(from provider: NSItemProvider, type: UTType) async throws -> String {
        try await withCheckedThrowingContinuation { continuation in
            provider.loadItem(forTypeIdentifier: type.identifier, options: nil) { value, error in
                if let url = value as? URL {
                    continuation.resume(returning: url.absoluteString)
                } else if let string = value as? String {
                    continuation.resume(returning: string)
                } else if let data = value as? Data, let string = String(data: data, encoding: .utf8) {
                    continuation.resume(returning: string)
                } else {
                    continuation.resume(throwing: error ?? ShareError.unreadable)
                }
            }
        }
    }

    private func showUnsupported(_ text: String = "ページのリンク・文・画像1枚に対応しています。\nNoahのアプリを開くと、受け取った物を確認できます。") {
        message.text = text
    }

    @objc private func closeExtension() {
        extensionContext?.completeRequest(returningItems: nil)
    }
}
