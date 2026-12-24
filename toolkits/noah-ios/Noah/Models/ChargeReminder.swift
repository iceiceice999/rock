import AppIntents
import UIKit
import UserNotifications

struct ChargeCheckIntent: AppIntent {
    static var title: LocalizedStringResource = "充電時にみんなの計算を確認"
    static var description = IntentDescription("充電器の接続時、参加がオフで通知を許可しているときにだけお知らせします。")
    static var openAppWhenRun: Bool = false
    static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed

    @MainActor func perform() async throws -> some IntentResult {
        UIDevice.current.isBatteryMonitoringEnabled = true
        try? await Task.sleep(for:.milliseconds(650))
        await ChargeReminder.request()
        return .result()
    }
}

struct NoahShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent:ChargeCheckIntent(), phrases:["\(.applicationName)の充電時の参加を確認"],
                    shortTitle:"充電時にみんなの計算を確認", systemImageName:"battery.100.bolt")
    }
}

@MainActor
enum ChargeReminder {
    static let id = "noah.charge.ask"
    static let on = "compute.enabled"
    static let notify = "compute.reminders"
    static let consent = "pool-participant-v2"
    static let last = "compute.lastReminder"
    static var connected: Bool {
        let state = UIDevice.current.batteryState
        return state == .charging || state == .full
    }

    static func allowed(connected:Bool, enabled:Bool, optedIn:Bool, since:TimeInterval) -> Bool {
        connected && !enabled && optedIn && since >= 60
    }

    static var wanted: Bool {
        let d = UserDefaults.standard
        return allowed(connected:connected, enabled:d.bool(forKey:on) && d.bool(forKey:consent),
                       optedIn:d.bool(forKey:notify), since:Date().timeIntervalSince1970 - d.double(forKey:last))
    }

    static func clear() {
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers:[id])
        center.removeDeliveredNotifications(withIdentifiers:[id])
    }

    static func request() async {
        guard wanted else { return }
        let center = UNUserNotificationCenter.current()
        let permission = await center.notificationSettings().authorizationStatus
        guard permission == .authorized, wanted else { return }
        let content = UNMutableNotificationContent()
        content.title = "Noah"
        content.body = "みんなの計算をオンにしていいですか？🥹"
        content.threadIdentifier = id
        let d = UserDefaults.standard
        d.set(Date().timeIntervalSince1970, forKey:last)
        do {
            try await center.add(UNNotificationRequest(identifier:id, content:content, trigger:nil))
            if !connected || !d.bool(forKey:notify) || d.bool(forKey:on) { clear() }
        } catch { d.removeObject(forKey:last) }
    }
}

final class ChargeDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application:UIApplication, didFinishLaunchingWithOptions options:[UIApplication.LaunchOptionsKey:Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    nonisolated func userNotificationCenter(_ center:UNUserNotificationCenter, willPresent notification:UNNotification) async -> UNNotificationPresentationOptions {
        let id = notification.request.identifier
        return await MainActor.run {
            id == ChargeReminder.id && ChargeReminder.connected && !ComputeManager.shared.enabled &&
                ComputeManager.shared.reminders ? [.banner, .list] : []
        }
    }

    nonisolated func userNotificationCenter(_ center:UNUserNotificationCenter, didReceive response:UNNotificationResponse) async {
        let identifier = response.notification.request.identifier
        guard response.actionIdentifier == UNNotificationDefaultActionIdentifier else { return }
        await MainActor.run {
            if identifier == ChargeReminder.id { ComputeManager.shared.open() }
        }
    }
}
