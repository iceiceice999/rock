import SwiftUI
import WebKit

// No script handlers, no native sign-in fields, no cookie reads. Noah's existing
// order screen writes the HttpOnly access cookie in the same WebKit store as
// the participant. Other Noah destinations continue to use Safari Services.
struct LineSettings: View {
    @Environment(\.dismiss) private var dismiss
    @State private var problem = false
    @State private var attempt = 0
    var body: some View {
        NavigationStack {
            VStack(alignment:.leading,spacing:10) {
                Text("登録済みの回線でクラウドアクセスを確認します。キーを再発行すると、以前のキーは使えなくなります。")
                    .font(.footnote).foregroundStyle(.secondary).padding(.horizontal)
                if problem {
                    ContentUnavailableView {
                        Label("回線設定を開けませんでした", systemImage:"simcard")
                    } description: {
                        Text("Noahの回線設定と対応するサインイン画面だけを開けます。接続を確認してください。")
                    } actions: {
                        Button("再試行") { problem = false; attempt += 1 }
                    }
                } else {
                    LineWebView(problem:$problem).id(attempt)
                }
            }
            .navigationTitle("eSIMの確認")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement:.confirmationAction) { Button("完了") { dismiss() } }
            }
        }
    }
}

enum LineNavigation {
    static func accepts(_ url:URL) -> Bool {
        guard url.scheme == "https", let host = url.host?.lowercased(),
              url.user == nil, url.password == nil, url.port == nil || url.port == 443 else { return false }
        if host == "avoado.si" {
            let path = url.standardized.path
            return ["/noah/purchases","/sky/purchases","/signin-with-chatgpt","/noah","/"].contains(path)
                || path.hasPrefix("/auth/") || path.hasPrefix("/api/auth/") || path.hasPrefix("/oauth/")
        }
        return ["auth.openai.com","auth0.openai.com","chatgpt.com","accounts.google.com","appleid.apple.com",
                "login.microsoftonline.com","login.live.com","challenges.cloudflare.com"].contains(host)
    }
}

private struct LineWebView: UIViewRepresentable {
    @Binding var problem:Bool
    func makeCoordinator() -> Coordinator { Coordinator(problem:$problem) }
    func makeUIView(context:Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
        let view = WKWebView(frame:.zero,configuration:configuration)
        view.navigationDelegate = context.coordinator
        view.allowsBackForwardNavigationGestures = true
        view.load(URLRequest(url:NoahURL.make("/noah/purchases")))
        return view
    }
    func updateUIView(_ view:WKWebView,context:Context) {}
    static func dismantleUIView(_ view:WKWebView,coordinator:Coordinator) {
        view.navigationDelegate = nil
        view.stopLoading()
    }
    final class Coordinator: NSObject, WKNavigationDelegate {
        var problem: Binding<Bool>
        init(problem: Binding<Bool>) { self.problem = problem }
        func webView(_ web:WKWebView, decidePolicyFor action:WKNavigationAction,
                     decisionHandler:@escaping (WKNavigationActionPolicy)->Void) {
            guard let url = action.request.url, LineNavigation.accepts(url) else {
                if action.targetFrame?.isMainFrame == true { problem.wrappedValue = true }
                decisionHandler(.cancel)
                return
            }
            if action.targetFrame == nil {
                decisionHandler(.cancel)
                web.load(action.request)
            } else { decisionHandler(.allow) }
        }
        func webView(_ web:WKWebView,didFailProvisionalNavigation navigation:WKNavigation!,withError error:Error) {
            if (error as NSError).code != NSURLErrorCancelled { problem.wrappedValue = true }
        }
    }
}
