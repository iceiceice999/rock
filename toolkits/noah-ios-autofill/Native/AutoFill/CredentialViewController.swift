import AuthenticationServices
import SwiftUI

final class CredentialViewController: ASCredentialProviderViewController {
    override func prepareInterfaceForUserChoosingTextToInsert() {
        let screen = ContactPicker(
            insert: { [weak self] value in
                self?.extensionContext.completeRequest(withTextToInsert: value, completionHandler: nil)
            },
            cancel: { [weak self] in
                self?.extensionContext.cancelRequest(withError: ASExtensionError(.userCanceled))
            }
        )
        let content = UIHostingController(rootView: screen)
        addChild(content)
        content.view.frame = view.bounds
        content.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(content.view)
        content.didMove(toParent: self)
    }

    override func prepareCredentialList(for serviceIdentifiers: [ASCredentialServiceIdentifier]) {
        extensionContext.cancelRequest(withError: ASExtensionError(.credentialIdentityNotFound))
    }
}

private struct ContactPicker: View {
    let insert: (String) -> Void
    let cancel: () -> Void

    @State private var contact: CompanionContact?
    @State private var message: String?
    @State private var busy = true

    var body: some View {
        NavigationStack {
            List {
                if let contact {
                    Section("入力する項目を選ぶ") {
                        ForEach(ContactField.allCases, id: \.self) { field in
                            if let value = contact.values[field.rawValue] {
                                Button {
                                    Task { await select(field: field, displayed: value) }
                                } label: {
                                    VStack(alignment: .leading, spacing: 5) {
                                        Text(field.title).font(.subheadline).foregroundStyle(.secondary)
                                        Text(value).foregroundStyle(.primary)
                                    }
                                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                                }
                                .disabled(busy)
                            }
                        }
                    }
                    if contact.values.isEmpty { Text("相棒に使いたい情報を保存してください。") }
                }
                if let message { Text(message).foregroundStyle(.secondary) }
                if busy { ProgressView("相棒に確認中…") }
            }
            .navigationTitle(contact?.companionName ?? "Noah 自動入力")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("キャンセル", action: cancel) }
            }
            .task { await load() }
        }
    }

    private func load() async {
        do {
            contact = try await CompanionAccess.contact()
        } catch {
            message = "SafariでNoahを開き、相棒との連携と登録情報の再利用を確認してください。"
        }
        busy = false
    }

    private func select(field: ContactField, displayed: String) async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            let latest = try await CompanionAccess.contact()
            guard latest.values[field.rawValue] == displayed else {
                contact = latest
                message = "登録情報が更新されました。入力する項目を選び直してください。"
                return
            }
            insert(displayed)
        } catch {
            contact = nil
            message = "登録情報を開けませんでした。Safariで相棒との連携と再利用を確認してください。"
        }
    }
}
