import XCTest
@testable import Noah

final class ComputeTests: XCTestCase {
    func testLineAccessStaysWithinKnownDestinations() throws {
        let yes = ["https://avoado.si/noah/purchases", "https://avoado.si/signin-with-chatgpt?return_to=%2Fnoah%2Fpurchases", "https://auth.openai.com/"]
        let no = ["https://avoado.si.invalid/noah/purchases", "http://avoado.si/noah/purchases", "https://avoado.si:8888/noah/purchases", "https://avoado.si/noah/other", "https://user@avoado.si/noah/purchases", "https://auth.openai.com.invalid/"]
        for link in yes { XCTAssertTrue(LineNavigation.accepts(try XCTUnwrap(URL(string:link)))) }
        for link in no { XCTAssertFalse(LineNavigation.accepts(try XCTUnwrap(URL(string:link)))) }
    }

    func testParticipantStateCannotClaimInventedWork() throws {
        func parsed(_ phase:String = "sharing", _ active:Int = 1, v:Int = 1) -> PoolState? {
            PoolState.parse("""
                {"v":\(v),"phase":"\(phase)","passedToday":3,"workers":1,"activeLots":\(active)}
                """)
        }
        XCTAssertTrue(try XCTUnwrap(parsed()).running)
        XCTAssertFalse(try XCTUnwrap(parsed("sharing",0)).running)
        XCTAssertFalse(try XCTUnwrap(parsed("closed",0)).running)
        XCTAssertEqual(parsed("signedOut",0)?.passedToday,3)
        XCTAssertNil(parsed("sharing",2))
        XCTAssertNil(parsed("sharing",-1))
        XCTAssertNil(parsed("script"))
        XCTAssertNil(parsed(v:2))
        XCTAssertNil(PoolState.parse("{}"))
        XCTAssertNil(PoolState.parse(String(repeating:" ",count:4200)))
    }

    @MainActor func testOffAndConnectedOnly() async {
        for i in 0..<16 {
            let actual = ChargeReminder.allowed(connected:i & 1 == 1, enabled:i & 2 == 2,
                                                optedIn:i & 4 == 4, since:i & 8 == 8 ? 60 : 59)
            XCTAssertEqual(actual, i == 13)
        }
    }

    @MainActor func testEveryConditionIsRequired() async {
        for i in 0..<32 {
            let reason = ComputeManager.reason(active:i & 1 == 1, plugged:i & 2 == 2, wifi:i & 4 == 4,
                                               lowPower:i & 8 == 8, hot:i & 16 == 16)
            XCTAssertEqual(reason == nil,i == 7)
        }
    }

    @MainActor func testPromptAndControlRequireConsent() async {
        let manager = ComputeManager.shared
        guard !UserDefaults.standard.bool(forKey:ChargeReminder.consent), !manager.enabled else { return }
        manager.open()
        XCTAssertTrue(manager.presented)
        XCTAssertFalse(manager.enabled)
        XCTAssertFalse(manager.needsConsent)
        manager.open(fromControl:true)
        XCTAssertFalse(manager.enabled)
        manager.resume()
        XCTAssertTrue(manager.status.contains("初回"))
        manager.pause()
        manager.start()
        XCTAssertTrue(manager.needsConsent)
        XCTAssertNil(manager.browser)
        manager.needsConsent = false
        manager.presented = false
    }
}
