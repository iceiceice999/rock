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
        app.buttons["キャンセル"].firstMatch.tap()
        XCTAssertTrue(slider.waitForExistence(timeout:6))
        XCTAssertFalse(app.buttons["compute-stop"].exists)
        app.swipeUp()
        XCTAssertTrue(app.switches["compute-reminders"].firstMatch.waitForExistence(timeout:5))
        app.buttons["compute-steps"].firstMatch.tap()
        app.swipeUp()
        let steps = XCTAttachment(screenshot:XCUIScreen.main.screenshot())
        steps.name = "09-Shortcuts"
        steps.lifetime = .keepAlways
        add(steps)
    }
}
