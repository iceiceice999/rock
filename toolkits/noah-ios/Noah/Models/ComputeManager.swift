import Observation
import SwiftUI
import Network
import UserNotifications
import WebKit
import Combine

struct PoolState: Decodable {
    enum Phase: String, Decodable {
        case signedOut, closed, updateRequired, idle, starting, sharing, stopping, rest, error
        var explanation: String {
            switch self {
            case .signedOut: "Noah用eSIMの接続を確認してください。"
            case .closed: "現在は参加受付を停止しています。計算は行っていません。"
            case .updateRequired: "Noahのアップデートが必要です。"
            case .idle: "計算の割り当てを待っています。"
            case .starting: "登録とプログラムを確認中です。"
            case .sharing: "みんなの計算に接続中です。"
            case .stopping: "計算を終了しています。"
            case .rest: "この端末は参加を一時停止しています。"
            case .error: "接続できません。しばらくしてから再確認します。"
            }
        }
    }
    let v, passedToday, workers: Int
    let phase: Phase
    let activeLots: Int?
    var running: Bool { phase == .sharing && (activeLots ?? 0) > 0 }
    static func parse(_ json:String) -> Self? {
        guard json.utf8.count < 4096,
              let result = try? JSONDecoder().decode(Self.self, from:Data(json.utf8)),
              result.v == 1, result.passedToday >= 0, (0...1).contains(result.workers),
              (0...result.workers).contains(result.activeLots ?? 0) else { return nil }
        return result
    }
}

@MainActor @Observable
final class ComputeManager {
    static let shared = ComputeManager()
    var presented = false
    var needsConsent = false
    private var controlIntro = false
    private(set) var enabled = false
    private(set) var connected = false
    private(set) var reminders = false
    private(set) var notificationDenied = false
    private(set) var pool: PoolState?
    private(set) var browser: WKWebView?
    private(set) var status = ""
    var running: Bool { enabled && pool?.running == true }
    var completed: Int { pool?.passedToday ?? 0 }
    var detail: String {
        "このiPhoneの空き時間を、ほかの人や運営の計算に貸します。参加にはNoah用eSIMと受付中の利用枠が必要です。"
    }
    @ObservationIgnored private var subscriptions = Set<AnyCancellable>()
    @ObservationIgnored private let network = NWPathMonitor()
    @ObservationIgnored private var wifi = false
    @ObservationIgnored private var foreground = false
    @ObservationIgnored private var visible = false
    @ObservationIgnored private var previouslyPlugged: Bool?
    @ObservationIgnored private var bridge: ComputeBridge?
    @ObservationIgnored private var retry: Task<Void,Never>?
    @ObservationIgnored private var coolUntil = Date.distantPast
    @ObservationIgnored private let prefs = UserDefaults.standard

    private init() {
        enabled = prefs.bool(forKey:ChargeReminder.on) && prefs.bool(forKey:ChargeReminder.consent)
        prefs.set(enabled, forKey:ChargeReminder.on)
        reminders = prefs.bool(forKey:ChargeReminder.notify)
        UIDevice.current.isBatteryMonitoringEnabled = true
        connected = ChargeReminder.connected
        if UIDevice.current.batteryState != .unknown { previouslyPlugged = connected }
        for name in [UIDevice.batteryStateDidChangeNotification, ProcessInfo.thermalStateDidChangeNotification,
                     .NSProcessInfoPowerStateDidChange] {
            NotificationCenter.default.publisher(for:name).receive(on:RunLoop.main)
                .sink { [weak self] _ in self?.refresh() }.store(in:&subscriptions)
        }
        network.pathUpdateHandler = { [weak self] path in
            let safe = path.status == .satisfied && path.usesInterfaceType(.wifi) && !path.isConstrained && !path.isExpensive
            Task { @MainActor in self?.wifi = safe; self?.refresh() }
        }
        network.start(queue:DispatchQueue(label:"si.avoado.noah.network"))
    }

    func activity(_ active:Bool) {
        foreground = active
        #if DEBUG && !PRODUCTION && targetEnvironment(simulator)
        if let session = DebugMCP.shared {
            session.onChange = { [weak self] in self?.refresh() }
            session.activity(active)
        }
        #endif
        refresh()
        if active && (reminders || notificationDenied) {
            Task {
                let auth = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
                notificationDenied = auth == .denied
                if notificationDenied { setReminders(false) }
            }
        }
    }
    func resume() { visible = true; refresh() }
    func pause() { visible = false; refresh() }
    func open(fromControl:Bool = false) {
        presented = true
        controlIntro = fromControl && !prefs.bool(forKey:ChargeReminder.consent)
        if fromControl && prefs.bool(forKey:ChargeReminder.consent) { start() }
        else if fromControl { status = "初回は規約を確認して、右にスライドしてください。" }
    }
    func start() {
        guard prefs.bool(forKey:ChargeReminder.consent) else { needsConsent = true; return }
        controlIntro = false
        enabled = true
        prefs.set(true, forKey:ChargeReminder.on)
        ChargeReminder.clear()
        refresh()
    }
    func accept() {
        prefs.set(true, forKey:ChargeReminder.consent)
        start()
    }
    func stop() {
        enabled = false
        prefs.set(false, forKey:ChargeReminder.on)
        refresh()
    }
    func setReminders(_ on:Bool) {
        guard on else {
            reminders = false
            prefs.set(false, forKey:ChargeReminder.notify)
            ChargeReminder.clear()
            return
        }
        Task {
            let granted = (try? await UNUserNotificationCenter.current().requestAuthorization(options:[.alert])) == true
            notificationDenied = !granted
            reminders = granted
            prefs.set(granted, forKey:ChargeReminder.notify)
        }
    }

    static func reason(active:Bool, plugged:Bool, wifi:Bool, lowPower:Bool, hot:Bool) -> String? {
        if !active { return "この画面に戻ると再開します。" }
        if !plugged { return "充電器につなぐと、接続を確認します。" }
        if lowPower { return "低電力モードのため一時停止中です。" }
        if hot { return "iPhoneが冷えるまで休みます。" }
        if !wifi { return "従量制でないWi-Fiを待っています。" }
        return nil
    }

    private func refresh() {
        #if DEBUG && !PRODUCTION && targetEnvironment(simulator)
        // Never instantiate the real participant bridge in a fixture session.
        if let fixture = DebugMCP.shared?.fixture {
            connected = fixture.plugged
            let reason = fixture.reason(active: foreground && visible && presented)
            finish("テスト用　" + (reason ?? fixture.blocked ?? "計算接続なし"))
            return
        }
        #endif
        connected = ChargeReminder.connected
        if UIDevice.current.batteryState != .unknown {
            if previouslyPlugged == false && connected && reminders && !enabled {
                Task { await ChargeReminder.request() }
            } else if !connected { ChargeReminder.clear() }
            previouslyPlugged = connected
        }
        guard enabled else { finish(controlIntro ? "初回は規約を確認して、右にスライドしてください。" : ""); return }
        let info = ProcessInfo.processInfo
        if info.thermalState == .serious || info.thermalState == .critical {
            coolUntil = Date().addingTimeInterval(300)
        }
        if let why = Self.reason(active:foreground && visible && presented, plugged:connected, wifi:wifi,
                                 lowPower:info.isLowPowerModeEnabled, hot:Date() < coolUntil) {
            finish(why)
            if foreground && visible && Date() < coolUntil { retryAfter(301) }
            return
        }
        guard bridge == nil else { return }
        retry?.cancel()
        status = "参加受付を確認中です。"
        let link = ComputeBridge()
        bridge = link
        browser = link.web
        link.receive = { [weak self, weak link] state in
            guard let self, let link, self.bridge === link else { return }
            guard let state else {
                self.finish("受付に接続できません。1分後に再確認します。")
                self.retryAfter(60)
                return
            }
            self.pool = state
            self.status = state.running ? "計算しています。いつでも停止できます。" : state.phase.explanation
            if state.phase == .idle { link.start() }
            if state.phase != .idle && state.phase != .starting { link.starting = false }
        }
        link.load()
    }

    private func retryAfter(_ seconds:Int) {
        retry?.cancel()
        retry = Task { [weak self] in
            do { try await Task.sleep(for:.seconds(seconds)) } catch { return }
            self?.refresh()
        }
    }
    private func finish(_ line:String) {
        retry?.cancel()
        bridge?.close()
        bridge = nil
        browser = nil
        pool = nil
        status = line
    }
}

// The existing participant page handles account checks, enrollment, consent,
// work isolation, leases and results. Only whitelisted status fields leave it.
@MainActor final class ComputeBridge: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
    static let url = URL(string:"https://avoado.si/noah/shared-compute/embed?app=ios&v=1.0.0")!
    let web:WKWebView
    var receive: ((PoolState?) -> Void)?
    var starting = false
    private var timeout: Task<Void,Never>?

    override init() {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        config.mediaTypesRequiringUserActionForPlayback = .all
        web = WKWebView(frame:.zero,configuration:config)
        super.init()
        web.configuration.userContentController.add(self,name:"noahPool")
        web.navigationDelegate = self
        web.isUserInteractionEnabled = false
        web.isOpaque = false
        web.backgroundColor = .clear
    }
    private func armTimeout(seconds:Int) {
        timeout?.cancel()
        timeout = Task { [weak self] in
            do { try await Task.sleep(for:.seconds(seconds)) } catch { return }
            self?.receive?(nil)
        }
    }
    func load() {
        armTimeout(seconds:35)
        var request = URLRequest(url:Self.url)
        request.allowsCellularAccess = false
        request.allowsExpensiveNetworkAccess = false
        request.allowsConstrainedNetworkAccess = false
        web.load(request)
    }
    func start() {
        guard !starting, web.url == Self.url else { return }
        starting = true
        web.evaluateJavaScript("void window.noahPoolEmbed.start({workers:1, kind:'browser'})") { [weak self] _, error in
            if error != nil { self?.receive?(nil) }
        }
    }
    func close() {
        timeout?.cancel()
        receive = nil
        web.configuration.userContentController.removeScriptMessageHandler(forName:"noahPool")
        if web.url == Self.url {
            let page = web
            page.evaluateJavaScript("void window.noahPoolEmbed?.stop()") { _,_ in page.stopLoading() }
        } else { web.stopLoading() }
        web.navigationDelegate = nil
    }
    func webView(_ webView:WKWebView, decidePolicyFor action:WKNavigationAction,
                 decisionHandler:@escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url == Self.url && action.targetFrame?.isMainFrame == true ? .allow : .cancel)
    }
    func webView(_ webView:WKWebView, didFail navigation:WKNavigation!, withError error:Error) { receive?(nil) }
    func webView(_ webView:WKWebView, didFailProvisionalNavigation navigation:WKNavigation!, withError error:Error) { receive?(nil) }
    func webViewWebContentProcessDidTerminate(_ webView:WKWebView) { receive?(nil) }
    func userContentController(_ controller:WKUserContentController, didReceive message:WKScriptMessage) {
        let origin = message.frameInfo.securityOrigin
        guard message.name == "noahPool", message.webView === web, message.frameInfo.isMainFrame,
              origin.protocol == "https", origin.host == "avoado.si", web.url == Self.url,
              let json = message.body as? String, let state = PoolState.parse(json) else { return }
        timeout?.cancel()
        // The embed sends a tick every five seconds while sharing. Avoid
        // reporting old work as active when its WebKit process stalls.
        if state.phase == .sharing { armTimeout(seconds:25) }
        if state.phase == .starting || state.phase == .idle { armTimeout(seconds:55) }
        receive?(state)
    }
}

struct ParticipantStatus: UIViewRepresentable {
    let page:WKWebView
    func makeUIView(context:Context) -> WKWebView { page }
    func updateUIView(_ uiView:WKWebView, context:Context) {}
}
