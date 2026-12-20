import XCTest

final class NoahUITests: XCTestCase {
    @MainActor
    func testGuestJourney() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments += ["-LocalCatalog","-AppleLanguages","(ja)","-AppleLocale","ja_JP","-hide.examples","NO","-intro.dismissed","NO"]
        app.launch()
        func snap(_ title:String) {
            let a = XCTAttachment(screenshot:XCUIScreen.main.screenshot())
            a.name = title
            a.lifetime = .keepAlways
            add(a)
        }
        func tap(_ element:XCUIElement) {
            XCTAssertTrue(element.waitForExistence(timeout:10), element.description)
            element.tap()
        }
        let first = app.buttons["quick-split"]
        XCTAssertTrue(first.waitForExistence(timeout:12))
        snap("01-Explore")
        tap(first)
        tap(app.buttons["入力例を使う"])
        tap(app.buttons["計算する"])
        XCTAssertTrue(app.staticTexts.containing(NSPredicate(format:"label CONTAINS %@", "3,000円")).firstMatch.waitForExistence(timeout:4))
        snap("02-Split")
        tap(app.tabBars.buttons["ツール"])
        snap("03-Tools")
        tap(app.buttons["workshop"])
        snap("04-Workshop")
        tap(app.tabBars.buttons["Eve"])
        snap("05-Eve")
        tap(app.buttons["旅行の持ち物を一緒に整理したい"])
        tap(app.buttons["eve-send"])
        XCTAssertTrue(app.alerts.firstMatch.waitForExistence(timeout:4))
        tap(app.alerts.buttons["キャンセル"])
        let draft = app.descendants(matching:.any)["eve-prompt"].firstMatch
        XCTAssertTrue((draft.value as? String)?.contains("旅行の持ち物") == true)
        tap(app.tabBars.buttons["保存"])
        snap("06-Saved")
    }
}
