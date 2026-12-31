import Foundation
import UIKit
import UniformTypeIdentifiers
import WebKit

private let bundleIdentifier = "si.avoado.eve.noah.offline"

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        let window = UIWindow(frame: UIScreen.main.bounds)
        window.rootViewController = NoahViewController()
        self.window = window
        window.makeKeyAndVisible()
        return true
    }
}

private final class DocumentPickerDelegate: NSObject, UIDocumentPickerDelegate {
    private let completion: ([URL]) -> Void
    private var completed = false

    init(completion: @escaping ([URL]) -> Void) {
        self.completion = completion
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        finish(urls)
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        finish([])
    }

    private func finish(_ urls: [URL]) {
        guard !completed else { return }
        completed = true
        completion(urls)
    }
}

private struct ExportSession {
    let name: String
    let expectedBytes: Int
    let url: URL
    let handle: FileHandle
    var receivedBytes: Int
    var nextIndex: Int
}

private final class NoahViewController: UIViewController, WKNavigationDelegate, WKUIDelegate,
    WKScriptMessageHandler, WKDownloadDelegate {
    private let maxExportBytes = 100 * 1024 * 1024
    private var server: LocalStaticServer?
    private var webView: WKWebView!
    private var pickerDelegate: DocumentPickerDelegate?
    private var exports: [String: ExportSession] = [:]
    private var downloads: [ObjectIdentifier: URL] = [:]
    private var origin: URL?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.98, green: 0.97, blue: 0.94, alpha: 1)
        configureWebView()
        startLocalServer()
    }

    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        // The server remains alive while the app is backgrounded so the PWA
        // origin and IndexedDB do not change during an interruption.
    }

    private func configureWebView() {
        let contentController = WKUserContentController()
        contentController.add(self, name: "noahExportChunk")
        contentController.addUserScript(WKUserScript(source: Self.exportBridge, injectionTime: .atDocumentEnd, forMainFrameOnly: false))

        let configuration = WKWebViewConfiguration()
        configuration.userContentController = contentController
        configuration.websiteDataStore = .default()
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true

        webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = false
        webView.isOpaque = false
        webView.backgroundColor = view.backgroundColor
        webView.scrollView.contentInsetAdjustmentBehavior = .always
        view.addSubview(webView)
        webView.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            webView.topAnchor.constraint(equalTo: view.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
    }

    private func startLocalServer() {
        guard let root = Bundle.main.url(forResource: "WebAssets", withExtension: nil) else {
            showFatal("WebAssets がアプリに含まれていません。")
            return
        }
        let server = LocalStaticServer(root: root)
        self.server = server
        server.start { [weak self] result in
            DispatchQueue.main.async {
                switch result {
                case .success(let port):
                    guard let self else { return }
                    let url = URL(string: "http://127.0.0.1:\(port)/index.html")!
                    self.origin = URL(string: "http://127.0.0.1:\(port)")
                    self.webView.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData))
                case .failure(let error):
                    self?.showFatal(error.localizedDescription)
                }
            }
        }
    }

    private func showFatal(_ message: String) {
        let label = UILabel()
        label.text = message
        label.numberOfLines = 0
        label.textAlignment = .center
        label.textColor = .secondaryLabel
        view.addSubview(label)
        label.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            label.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 24),
            label.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -24),
            label.centerYAnchor.constraint(equalTo: view.centerYAnchor),
        ])
    }

    private func isAllowed(_ url: URL) -> Bool {
        if url.scheme == "blob" || url.scheme == "data" { return true }
        guard let origin, url.scheme == origin.scheme, url.host == origin.host, url.port == origin.port else {
            return false
        }
        return true
    }

    // MARK: WKNavigationDelegate

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.cancel)
            return
        }
        if isAllowed(url) {
            decisionHandler(.allow)
        } else {
            decisionHandler(.cancel)
        }
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationResponse: WKNavigationResponse,
        decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void
    ) {
        if let url = navigationResponse.response.url, isAllowed(url) {
            decisionHandler(.allow)
        } else {
            decisionHandler(.cancel)
        }
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    // MARK: WKUIDelegate

    func webView(
        _ webView: WKWebView,
        runOpenPanelWith parameters: WKOpenPanelParameters,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping @MainActor @Sendable ([URL]?) -> Void
    ) {
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [UTType.data], asCopy: true)
        picker.allowsMultipleSelection = parameters.allowsMultipleSelection
        let delegate = DocumentPickerDelegate { [weak self] urls in
            self?.pickerDelegate = nil
            completionHandler(urls)
        }
        pickerDelegate = delegate
        picker.delegate = delegate
        present(picker, animated: true)
    }

    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        // There is no second browsing context in the offline app. Downloads
        // are handled by the native share bridge instead.
        return nil
    }

    // MARK: Blob export bridge

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "noahExportChunk", let body = message.body as? [String: Any],
              let kind = body["kind"] as? String, let token = body["token"] as? String else { return }
        switch kind {
        case "start": startExport(token: token, body: body)
        case "chunk": receiveExportChunk(token: token, body: body)
        case "finish": finishExport(token: token)
        case "error": abortExport(token: token)
        default: break
        }
    }

    private func startExport(token: String, body: [String: Any]) {
        guard exports[token] == nil,
              let rawName = body["name"] as? String,
              let expected = body["size"] as? Int,
              expected >= 0, expected <= maxExportBytes else { return }
        let name = safeFilename(rawName)
        let url = FileManager.default.temporaryDirectory
            .appendingPathComponent("eve-noah-\(UUID().uuidString)-\(name)")
        guard FileManager.default.createFile(atPath: url.path, contents: nil),
              let handle = try? FileHandle(forWritingTo: url) else { return }
        exports[token] = ExportSession(name: name, expectedBytes: expected, url: url, handle: handle, receivedBytes: 0, nextIndex: 0)
    }

    private func receiveExportChunk(token: String, body: [String: Any]) {
        guard var session = exports[token],
              let encoded = body["data"] as? String,
              let index = body["index"] as? Int,
              index == session.nextIndex,
              let bytes = Data(base64Encoded: encoded),
              session.receivedBytes + bytes.count <= session.expectedBytes,
              session.receivedBytes + bytes.count <= maxExportBytes else {
            abortExport(token: token)
            return
        }
        do {
            try session.handle.write(contentsOf: bytes)
            session.receivedBytes += bytes.count
            session.nextIndex += 1
            exports[token] = session
        } catch {
            abortExport(token: token)
        }
    }

    private func finishExport(token: String) {
        guard let session = exports.removeValue(forKey: token), session.receivedBytes == session.expectedBytes else {
            abortExport(token: token)
            return
        }
        try? session.handle.close()
        presentShare(for: session.url)
    }

    private func abortExport(token: String) {
        guard let session = exports.removeValue(forKey: token) else { return }
        try? session.handle.close()
        try? FileManager.default.removeItem(at: session.url)
    }

    private func safeFilename(_ raw: String) -> String {
        let candidate = raw.split(whereSeparator: { $0 == "/" || $0 == "\\" }).last.map(String.init) ?? "download"
        let filtered = candidate.unicodeScalars.filter { scalar in
            scalar.value >= 0x20 && scalar.value != 0x7f && scalar.value != 0x3a
        }
        let name = String(String.UnicodeScalarView(filtered)).trimmingCharacters(in: .whitespacesAndNewlines)
        return name.isEmpty ? "download.bin" : String(name.prefix(180))
    }

    private func presentShare(for url: URL) {
        let share = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        share.completionWithItemsHandler = { _, _, _, _ in
            try? FileManager.default.removeItem(at: url)
        }
        if let popover = share.popoverPresentationController {
            popover.sourceView = view
            popover.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.maxY - 80, width: 1, height: 1)
        }
        present(share, animated: true)
    }

    // MARK: WKDownloadDelegate fallback

    func download(
        _ download: WKDownload,
        decideDestinationUsing response: URLResponse,
        suggestedFilename: String,
        completionHandler: @escaping (URL?) -> Void
    ) {
        let name = safeFilename(suggestedFilename)
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("eve-noah-\(UUID().uuidString)-\(name)")
        downloads[ObjectIdentifier(download)] = url
        completionHandler(url)
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let url = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
        presentShare(for: url)
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        if let url = downloads.removeValue(forKey: ObjectIdentifier(download)) {
            try? FileManager.default.removeItem(at: url)
        }
    }

    private static let exportBridge = #"""
    (() => {
      const handler = () => window.webkit?.messageHandlers?.noahExportChunk;
      const post = (kind, payload) => handler()?.postMessage({kind, ...payload});
      const start = (anchor) => {
        const href = anchor.href;
        if (!href || !href.startsWith('blob:')) return false;
        const token = (globalThis.crypto?.randomUUID?.() || (Date.now().toString(36) + Math.random().toString(36).slice(2)));
        const name = anchor.download || 'download.bin';
        fetch(href).then(response => response.blob()).then(blob => {
          post('start', {token, name, size: blob.size});
          const chunkBytes = 1024 * 1024;
          let offset = 0, index = 0;
          const next = () => {
            if (offset >= blob.size) {
              post('finish', {token});
              URL.revokeObjectURL(href);
              return;
            }
            const reader = new FileReader();
            reader.onload = () => {
              const value = String(reader.result || ''), comma = value.indexOf(',');
              if (comma < 0) { post('error', {token}); return; }
              const part = blob.slice(offset, offset + chunkBytes);
              post('chunk', {token, index, data: value.slice(comma + 1)});
              offset += part.size;
              index += 1;
              next();
            };
            reader.onerror = () => post('error', {token});
            reader.readAsDataURL(blob.slice(offset, offset + chunkBytes));
          };
          next();
        }).catch(() => post('error', {token}));
        return true;
      };
      document.addEventListener('click', event => {
        const target = event.target;
        const anchor = target instanceof Element ? target.closest('a[download]') : null;
        if (anchor && start(anchor)) {
          event.preventDefault();
          event.stopImmediatePropagation();
        }
      }, true);
    })();
    """#
}
