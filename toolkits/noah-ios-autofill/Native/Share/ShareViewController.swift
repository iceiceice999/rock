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
        let providers = extensionItem.attachments ?? []
        let typeIdentifier: String
        if providers.contains(where: { $0.hasItemConformingToTypeIdentifier(UTType.url.identifier) }) {
            typeIdentifier = UTType.url.identifier
        } else if providers.contains(where: { $0.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) }) {
            typeIdentifier = UTType.plainText.identifier
        } else {
            showUnsupported()
            return
        }
        guard let provider = providers.first(where: { $0.hasItemConformingToTypeIdentifier(typeIdentifier) }) else {
            showUnsupported()
            return
        }
        provider.loadItem(forTypeIdentifier: typeIdentifier, options: nil) { [weak self] value, error in
            DispatchQueue.main.async {
                guard let self,
                      error == nil,
                      let value,
                      let url = Self.url(from: value),
                      let shareItem = NoahShareItem(
                        url: url,
                        title: extensionItem.attributedTitle?.string ?? url.host ?? "共有したページ"
                      ) else {
                    self?.showUnsupported()
                    return
                }
                guard NoahShareInbox.append(shareItem) else {
                    self.showUnsupported("Noahの共有領域に保存できませんでした。Noahのアプリを開いて、もう一度試してください。")
                    return
                }
                self.message.text = "URLと題名をNoahに渡しました。\nNoahのアプリを開くと見えます。"
            }
        }
    }

    private static func url(from value: NSSecureCoding) -> URL? {
        if let url = value as? URL { return url }
        if let url = value as? NSURL { return url as URL }
        if let string = value as? String { return URL(string: string) }
        return nil
    }

    private func showUnsupported(_ text: String = "URLと題名だけ対応しています。\nNoahのアプリを開くと、受け取ったページを確認できます。") {
        message.text = text
    }

    @objc private func closeExtension() {
        extensionContext?.completeRequest(returningItems: nil)
    }
}
