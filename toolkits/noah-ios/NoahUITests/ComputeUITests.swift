import XCTest

final class ComputeUITests: XCTestCase {
    @MainActor func testInviteSwipeAndCancel() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments += ["-LocalCatalog","-AppleLanguages","(ja)","-AppleLocale","ja_JP",
                                "-pool-participant-v2","NO","-compute.enabled","NO","-compute.reminders","NO"]
        app.launch()
        let menu = app.tabBars.buttons["メニュー"].firstMatch
        XCTAssertTrue(menu.waitForExistence(timeout:20))
        menu.tap()
        let row = app.buttons["compute-open"].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout:10))
        row.tap()
        let slider = app.buttons["compute-start"].firstMatch
        XCTAssertTrue(slider.waitForExistence(timeout:10))
        let shot = XCTAttachment(screenshot:XCUIScreen.main.screenshot())
        shot.name = "08-Compute"
        shot.lifetime = .keepAlways
        add(shot)
        let start = slider.coordinate(withNormalizedOffset:CGVector(dx:0.1,dy:0.5))
        start.press(forDuration:0.12, thenDragTo:slider.coordinate(withNormalizedOffset:CGVector(dx:0.47,dy:0.5)))
        XCTAssertFalse(app.buttons["同意して参加する"].exists)
        start.press(forDuration:0.12, thenDragTo:slider.coordinate(withNormalizedOffset:CGVector(dx:0.96,dy:0.5)))
        XCTAssertTrue(app.buttons["同意して参加する"].waitForExistence(timeout:6))
        // iOS 26 may use an anchored popover with outside-tap dismissal.
        let cancel = app.buttons["キャンセル"].firstMatch
        if cancel.exists { cancel.tap() }
        else { app.coordinate(withNormalizedOffset:CGVector(dx:0.07,dy:0.8)).tap() }
        XCTAssertTrue(app.buttons["同意して参加する"].waitForNonExistence(timeout:6))
        XCTAssertTrue(slider.waitForExistence(timeout:6))
        XCTAssertFalse(app.buttons["compute-stop"].exists)
        app.swipeUp()
        XCTAssertTrue(app.switches["compute-reminders"].firstMatch.waitForExistence(timeout:5))
        app.descendants(matching:.any).matching(identifier:"compute-steps").firstMatch.tap()
        app.swipeUp()
        let steps = XCTAttachment(screenshot:XCUIScreen.main.screenshot())
        steps.name = "09-Shortcuts"
        steps.lifetime = .keepAlways
        add(steps)
    }
}
