import XCTest

final class NoahUITests: XCTestCase {
    @MainActor func testGuestJourney() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments += ["-LocalCatalog","-AppleLanguages","(ja)","-AppleLocale","ja_JP","-hide.examples","NO","-intro.dismissed","NO"]
        app.launch()
        func element(_ key: String) -> XCUIElement {
            app.descendants(matching:.any).matching(identifier:key).firstMatch
        }
        func waitUntilVisible(_ item:XCUIElement,file:StaticString = #filePath,line:UInt = #line) {
            XCTAssertTrue(item.waitForExistence(timeout:18), "Missing element \(item)",file:file,line:line)
        }
        func tap(_ item:XCUIElement,file:StaticString = #filePath,line:UInt = #line) {
            waitUntilVisible(item,file:file,line:line)
            item.tap()
        }
        func snap(_ title:String,after marker:XCUIElement) {
            waitUntilVisible(marker)
            let proof = XCTAttachment(screenshot:XCUIScreen.main.screenshot())
            proof.name = title
            proof.lifetime = .keepAlways
            add(proof)
        }
        snap("01-Explore",after:element("card-mcp-registry:ai.openstays/property-passports"))
        tap(element("quick-split"))
        tap(element("instant-example"))
        tap(element("instant-run"))
        let result = element("instant-result")
        snap("02-Split",after:result)
        XCTAssertTrue(result.label.contains("3,000円"),result.label)
        tap(app.tabBars.buttons["ツール"].firstMatch)
        snap("03-Tools",after:element("workshop"))
        tap(element("workshop"))
        snap("04-Workshop",after:element("workshop-title"))
        tap(app.tabBars.buttons["Eve"].firstMatch)
        let sample = "旅行の持ち物を一緒に整理したい"
        snap("05-Eve",after:element("example-" + sample))
        tap(element("example-" + sample))
        tap(element("eve-send"))
        tap(app.alerts.buttons["キャンセル"].firstMatch)
        XCTAssertFalse(app.alerts.firstMatch.waitForExistence(timeout:1))
        let draft = element("eve-prompt")
        waitUntilVisible(draft)
        XCTAssertEqual(draft.value as? String,sample)
        tap(app.tabBars.buttons["保存"].firstMatch)
        snap("06-Saved",after:app.segmentedControls.firstMatch)
    }
}
