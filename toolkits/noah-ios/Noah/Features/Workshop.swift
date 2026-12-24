import SwiftUI
import PhotosUI
import CoreTransferable
import UniformTypeIdentifiers

private enum Ink {
    static let background = Color(red: 9 / 255, green: 10 / 255, blue: 13 / 255)
    static let panel = Color(red: 24 / 255, green: 26 / 255, blue: 31 / 255)
    static let mint = Color(red: 145 / 255, green: 248 / 255, blue: 212 / 255)
    static let text = Color(white: 0.96)
    static let caption = Color(white: 0.73)
}

struct WorkshopView: View {
    var body: some View {
        WorkshopPage(title: "写真・QR・文章") {
            VStack(alignment: .leading, spacing: 10) {
                Label("ログイン不要", systemImage: "lock.open")
                    .font(.subheadline.weight(.medium)).foregroundStyle(Ink.mint)
                Text("何を作りますか？").font(.title.bold()).accessibilityIdentifier("workshop-title")
                Text("選んだ写真や入力した内容は、このiPhoneの中で処理します。")
                    .font(.subheadline).foregroundStyle(Ink.caption)
            }
            .padding(.vertical, 8)
            VStack(spacing: 12) {
                NavigationLink {
                    PhotoWorkshop()
                } label: {
                    toolRow("写真を軽くする", detail: "JPEGに変換して容量を比較", icon: "photo.on.rectangle.angled")
                }
                NavigationLink {
                    QRWorkshop()
                } label: {
                    toolRow("QRコードを作る", detail: "リンクや文章を画像で共有", icon: "qrcode")
                }
                NavigationLink {
                    TextWorkshop()
                } label: {
                    toolRow("テキストを整える", detail: "空白や空行を整理して文字数を確認", icon: "text.alignleft")
                }
            }
            .buttonStyle(.plain)
        }
    }

    private func toolRow(_ title: String, detail: String, icon: String) -> some View {
        HStack(spacing: 14) {
            Image(systemName: icon)
                .font(.title2.weight(.medium))
                .foregroundStyle(Ink.mint)
                .frame(width: 48, height: 48)
                .background(Ink.mint.opacity(0.09), in: RoundedRectangle(cornerRadius: 14))
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 5) {
                Text(title).font(.headline)
                Text(detail).font(.subheadline).foregroundStyle(Ink.caption)
            }
            Spacer(minLength: 0)
            Image(systemName: "chevron.right")
                .font(.footnote.bold()).foregroundStyle(Ink.caption)
                .accessibilityHidden(true)
        }
        .workshopPanel()
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

private struct WorkshopPage<Content: View>: View {
    let title: String
    @ViewBuilder let content: () -> Content

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20, content: content)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(20)
        }
        .scrollDismissesKeyboard(.interactively)
        .foregroundStyle(Ink.text)
        .tint(Ink.mint)
        .background(Ink.background.ignoresSafeArea())
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
        .preferredColorScheme(.dark)
    }
}

private extension View {
    func workshopPanel() -> some View {
        padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Ink.panel, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
    }
}

private struct WorkshopAction: View {
    let title: String
    let icon: String
    var primary = true

    var body: some View {
        Label(title, systemImage: icon)
            .font(.headline)
            .multilineTextAlignment(.center)
            .foregroundStyle(primary ? Ink.background : Ink.mint)
            .padding(.horizontal, 14)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 52)
            .background(primary ? Ink.mint : Ink.mint.opacity(0.10), in: RoundedRectangle(cornerRadius: 16))
            .contentShape(Rectangle())
    }
}

private struct WorkshopStatus: View {
    let text: String
    var icon: String? = nil
    var isError = false

    var body: some View {
        VStack(spacing: 14) {
            if let icon {
                Image(systemName: icon)
                    .font(.system(size: 38, weight: .light))
                    .foregroundStyle(isError ? Color.orange : Ink.mint)
                    .accessibilityHidden(true)
            } else {
                ProgressView().accessibilityHidden(true)
            }
            Text(text).font(.subheadline).foregroundStyle(Ink.caption)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity, minHeight: 144)
        .workshopPanel()
    }
}

private struct PhotoFile: Transferable {
    let data: Data
    static var transferRepresentation: some TransferRepresentation {
        DataRepresentation(exportedContentType: .jpeg) { (file: PhotoFile) in file.data }
            .suggestedFileName("Noah-photo.jpg")
    }
}

private struct QRFile: Transferable {
    let data: Data
    static var transferRepresentation: some TransferRepresentation {
        DataRepresentation(exportedContentType: .png) { (file: QRFile) in file.data }
            .suggestedFileName("Noah-QR.png")
    }
}

private struct PhotoWorkshop: View {
    @State private var processor = WorkshopProcessor()
    @State private var selected: PhotosPickerItem?
    @State private var quality = 70
    @State private var source: WorkshopProcessor.Source?
    @State private var result: PhotoResult?
    @State private var failure: String?
    @State private var retry = 0

    private struct Request: Equatable {
        let item: PhotosPickerItem?
        let retry: Int
    }

    private struct Compression: Equatable {
        let id: UUID?
        let quality: Int
    }

    private struct PhotoResult {
        let data: Data
        let preview: UIImage
        let key: Compression
    }

    private var request: Request { Request(item: selected, retry: retry) }
    private var key: Compression { Compression(id: source?.id, quality: quality) }

    var body: some View {
        WorkshopPage(title: "写真を軽くする") {
            if let failure {
                WorkshopStatus(text: failure, icon: "exclamationmark.triangle", isError: true)
                Button { retry += 1 } label: {
                    WorkshopAction(title: "もう一度試す", icon: "arrow.clockwise", primary: false)
                }
            } else if let source, let result, result.key == key {
                photoOutput(result, source: source)
            } else if selected != nil {
                WorkshopStatus(text: source == nil ? "写真を読み込み中…" : "圧縮中…")
            } else {
                WorkshopStatus(text: "容量を小さくしたい写真を1枚選んでください。", icon: "photo.badge.plus")
            }
            if source != nil, failure == nil {
                VStack(alignment: .leading, spacing: 12) {
                    Text("JPEGの画質").font(.headline)
                    Picker("JPEGの画質", selection: $quality) {
                        Text("軽量").tag(40)
                        Text("標準").tag(70)
                        Text("高画質").tag(90)
                    }
                    .pickerStyle(.segmented)
                    .frame(minHeight: 44)
                }
            }
            if let result, result.key == key, failure == nil {
                ShareLink(item: PhotoFile(data: result.data),
                          preview: SharePreview("Noah-photo.jpg", image: Image(uiImage: result.preview))) {
                    WorkshopAction(title: "JPEGを共有・保存", icon: "square.and.arrow.up")
                }
            }
            PhotosPicker(selection: $selected, matching: .images, preferredItemEncoding: .current) {
                WorkshopAction(title: selected == nil ? "写真を選ぶ" : "別の写真を選ぶ",
                               icon: "photo.on.rectangle", primary: selected == nil)
            }
            Text("元の写真はそのまま残ります。長辺は最大2,048ピクセル、透明部分は白、アニメーションは静止画になります。")
                .font(.footnote).foregroundStyle(Ink.caption)
        }
        .task(id: request) { [request] in await load(request) }
        .task(id: key) { [key] in await compress(key) }
    }

    private func photoOutput(_ result: PhotoResult, source: WorkshopProcessor.Source) -> some View {
        let delta = source.originalBytes - result.data.count
        let percent = Int((Double(abs(delta)) * 100 / Double(source.originalBytes)).rounded())
        return VStack(alignment: .leading, spacing: 12) {
            Image(uiImage: result.preview)
                .resizable().scaledToFit()
                .frame(maxWidth: .infinity, maxHeight: 235)
                .accessibilityLabel("圧縮後の写真")
            ViewThatFits(in: .horizontal) {
                HStack { sizes(source.originalBytes, result.data.count) }.fixedSize()
                VStack(alignment: .leading) { sizes(source.originalBytes, result.data.count) }
            }
            .font(.headline.monospacedDigit())
            Text(delta > 0 ? (percent == 0 ? "1%未満の削減" : "\(percent)% 削減") :
                 (delta == 0 ? "元の写真と同じ容量です。" : "容量が増えました。元の写真のほうが軽量です。"))
                .foregroundStyle(delta > 0 ? Ink.mint : Ink.caption).font(.subheadline)
        }
        .workshopPanel()
    }

    @ViewBuilder private func sizes(_ before: Int, _ after: Int) -> some View {
        Text("元 \(ByteCountFormatter.string(fromByteCount: Int64(before), countStyle: .file))")
        Image(systemName: "arrow.right").foregroundStyle(Ink.caption).accessibilityHidden(true)
        Text("変換後 \(ByteCountFormatter.string(fromByteCount: Int64(after), countStyle: .file))")
    }

    private func load(_ request: Request) async {
        result = nil
        source = nil
        failure = nil
        guard let item = request.item else { return }
        do {
            guard let data = try await item.loadTransferable(type: Data.self) else {
                throw WorkshopFailure.unreadablePhoto
            }
            try Task.checkCancellation()
            let photo = try await processor.preparePhoto(data)
            try Task.checkCancellation()
            source = photo
        } catch {
            guard !Task.isCancelled else { return }
            failure = WorkshopFailure.unreadablePhoto.localizedDescription
        }
    }

    private func compress(_ input: Compression) async {
        guard let source, input.id == source.id else { return }
        do {
            let data = try await processor.jpeg(source, quality: input.quality)
            try Task.checkCancellation()
            guard let preview = UIImage(data: data) else { throw WorkshopFailure.exportFailed }
            result = PhotoResult(data: data, preview: preview, key: input)
        } catch {
            guard !Task.isCancelled else { return }
            failure = WorkshopFailure.exportFailed.localizedDescription
        }
    }
}

private struct WorkshopEditor: View {
    @Binding var text: String
    let title: String
    let placeholder: String
    @FocusState private var editing: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text(title).font(.headline)
                Spacer(minLength: 6)
                if !text.isEmpty {
                    Button { text = "" } label: {
                        Image(systemName: "xmark.circle.fill")
                            .frame(width: 44, height: 44)
                    }
                    .accessibilityLabel("入力を消去")
                }
                if editing {
                    Button("完了") { editing = false }
                        .frame(minWidth: 44, minHeight: 44)
                }
            }
            .frame(minHeight: 44)
            TextEditor(text: $text)
                .focused($editing)
                .font(.body)
                .scrollContentBackground(.hidden)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .frame(height: 122)
                .overlay(alignment: .topLeading) {
                    if text.isEmpty {
                        Text(placeholder).foregroundStyle(Ink.caption)
                            .padding(.horizontal, 5).padding(.vertical, 8)
                            .allowsHitTesting(false).accessibilityHidden(true)
                    }
                }
                .accessibilityLabel(title)
                .accessibilityHint(placeholder)
        }
        .workshopPanel()
    }
}

private struct QRWorkshop: View {
    private struct Output {
        let input: String
        let data: Data
        let image: UIImage
    }

    @State private var processor = WorkshopProcessor()
    @State private var text = ""
    @State private var output: Output?
    @State private var failure: String?
    @State private var retry = 0

    var body: some View {
        WorkshopPage(title: "QRコードを作る") {
            WorkshopEditor(text: $text, title: "リンクまたは文章",
                           placeholder: "https://example.com")
            if text.isEmpty {
                WorkshopStatus(text: "入力するとここにQRコードが表示されます。", icon: "qrcode")
            } else if text.utf8.count > WorkshopText.qrLimit {
                WorkshopStatus(text: WorkshopFailure.oversizedQR.localizedDescription,
                               icon: "exclamationmark.triangle", isError: true)
            } else if let output, output.input == text {
                Image(uiImage: output.image)
                    .interpolation(.none).resizable().scaledToFit()
                    .frame(maxWidth: 258)
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                    .frame(maxWidth: .infinity)
                    .accessibilityLabel("入力した内容のQRコード")
                ShareLink(item: QRFile(data: output.data),
                          preview: SharePreview("Noah-QR.png", image: Image(uiImage: output.image))) {
                    WorkshopAction(title: "PNGを共有・保存", icon: "square.and.arrow.up")
                }
            } else if let failure {
                WorkshopStatus(text: failure, icon: "exclamationmark.triangle", isError: true)
                Button { retry += 1 } label: {
                    WorkshopAction(title: "もう一度試す", icon: "arrow.clockwise", primary: false)
                }
            } else {
                WorkshopStatus(text: "作成中…")
            }
            Text("QRコードは誰でも読み取れます。パスワードなどの機密情報は含めないでください。")
                .font(.footnote).foregroundStyle(Ink.caption)
        }
        .task(id: QRRequest(input: text, retry: retry)) { [text] in
            await generate(text)
        }
    }

    private struct QRRequest: Equatable {
        let input: String
        let retry: Int
    }

    private func generate(_ value: String) async {
        output = nil
        failure = nil
        guard !value.isEmpty, value.utf8.count <= WorkshopText.qrLimit else { return }
        do {
            try await Task.sleep(for: .milliseconds(200))
            let png = try await processor.qrCode(value)
            try Task.checkCancellation()
            guard let image = UIImage(data: png) else { throw WorkshopFailure.exportFailed }
            output = Output(input: value, data: png, image: image)
        } catch {
            guard !Task.isCancelled else { return }
            failure = error.localizedDescription
        }
    }
}

private struct TextWorkshop: View {
    @State private var text = ""
    @State private var collapseSpaces = true
    @State private var removeEmpty = false
    @State private var copied: String?

    var body: some View {
        let cleaned = WorkshopText.clean(text, collapseSpaces: collapseSpaces, removeEmpty: removeEmpty)
        WorkshopPage(title: "テキストを整える") {
            WorkshopEditor(text: $text, title: "元の文章", placeholder: "ここに文章を入力、またはペースト")
            VStack(alignment: .leading, spacing: 4) {
                Toggle("連続する空白を1つに", isOn: $collapseSpaces)
                    .frame(minHeight: 44)
                Divider()
                Toggle("空行を削除", isOn: $removeEmpty)
                    .frame(minHeight: 44)
                Text("各行の前後の空白は自動で取り除きます。")
                    .font(.footnote).foregroundStyle(Ink.caption)
            }
            .workshopPanel()
            if text.isEmpty {
                WorkshopStatus(text: "文章を入力すると、整理後の文字数と行数を確認できます。", icon: "text.badge.checkmark")
            } else if cleaned.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                WorkshopStatus(text: "空白と改行以外の文字を入力してください。", icon: "text.cursor")
            } else {
                VStack(alignment: .leading, spacing: 12) {
                    Text("整理後").font(.headline)
                    Text("\(text.count)文字 → \(cleaned.count)文字  ·  \(WorkshopText.lineCount(cleaned))行")
                        .font(.subheadline.monospacedDigit()).foregroundStyle(Ink.mint)
                    Text(verbatim:String(cleaned.prefix(400))).lineLimit(8).textSelection(.enabled)
                    if cleaned.count > 400 { Text("先頭を表示中。コピーすると全文を取れます。").font(.caption) }
                }
                .workshopPanel()
                Button {
                    UIPasteboard.general.setItems([[UTType.plainText.identifier: cleaned]], options:[.localOnly:true])
                    copied = cleaned
                    UIAccessibility.post(notification: .announcement, argument: "コピーしました")
                } label: {
                    WorkshopAction(title: copied == cleaned ? "コピーしました" : "整理した文章をコピー",
                                   icon: copied == cleaned ? "checkmark" : "doc.on.doc")
                }
                .task(id: copied) {
                    guard copied != nil else { return }
                    do {
                        try await Task.sleep(for: .seconds(2))
                        copied = nil
                    } catch { }
                }
            }
        }
        .onChange(of: cleaned) { copied = nil }
    }
}
