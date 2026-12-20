import XCTest
@testable import Noah

final class InstantTests: XCTestCase {
    // Same local Friday as tests/noah-wish.test.mjs. No dependency on the host time zone.
    private var friday: InstantEngine {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0)!
        let date = calendar.date(from: DateComponents(year: 2026, month: 12, day: 4, hour: 15))!
        return InstantEngine(now: date, timeZone: calendar.timeZone)
    }

    private func answer(_ id: String, _ input: String, file: StaticString = #filePath, line: UInt = #line) -> [InstantBlock] {
        guard case let .answer(blocks) = friday.run(id, input) else {
            XCTFail("Expected an answer for \(id)", file: file, line: line)
            return []
        }
        return blocks
    }

    func testExamplesAndDefaults() {
        XCTAssertEqual(InstantExample.catalog.count, 12)
        for (id, sample) in InstantExample.catalog {
            let blocks = answer(id, sample.text)
            XCTAssertFalse(blocks.isEmpty)
            XCTAssertEqual(friday.run(id, sample.text), .answer(blocks))
            if sample.automatic {
                XCTAssertFalse(answer(id, "").isEmpty)
            } else if case .answer = friday.run(id, "") {
                XCTFail("Missing input should prompt for \(id)")
            }
        }
    }

    func testChoiceBoundariesAndTaskList() {
        XCTAssertEqual(friday.choices("行くか行かないか"), ["行く", "行かない"])
        XCTAssertEqual(friday.choices("とんかつかカレー"), ["とんかつ", "カレー"])
        XCTAssertEqual(friday.choices("お昼はパスタかうどんか"), ["パスタ", "うどん"])
        XCTAssertEqual(answer("list", "今日やることは洗濯と買い物"), [.rows("やること", ["洗濯", "買い物"], check: true)])
        XCTAssertEqual(answer("list", "洗濯して、買い物、買い物"), [.rows("やること", ["洗濯する", "買い物"], check: true)])
    }

    func testExactAndRoundedSplits() {
        for text in ["1万2千円を4人で", "１２，０００円を４人で", "一万二千円を四人で", "1.2万円を4人で"] {
            XCTAssertEqual(answer("split", text).first, .headline("1人 3,000円", "12,000円 ÷ 4人"))
        }
        let odd = answer("split", "9800円を3人で").map(\.plainText).joined()
        XCTAssertTrue(odd.contains("3,300円") && odd.contains("100円 余ります"))
        XCTAssertTrue(odd.contains("3,268円") && odd.contains("3,266円"))
        for text in ["4人", "0円を2人", "500円を1人", "500円を2.5人", "2億円を3人", "-45円を2人"] {
            if case .answer = friday.run("split", text) { XCTFail(text) }
        }
    }

    func testCalendarAndInvalidDate() {
        XCTAssertEqual(answer("days", "クリスマスまであと何日").first, .headline("あと 21 日", "2026年12月25日（金）"))
        XCTAssertEqual(answer("days", "来週の金曜まで").first, .headline("あと 7 日", "2026年12月11日（金）"))
        XCTAssertEqual(answer("days", "3月14日は何曜日").first, .headline("日曜日", "2027年3月14日（日）"))
        XCTAssertTrue(answer("days", "2月29日").first?.plainText.contains("2028年2月29日") == true)
        if case .answer = friday.run("days", "2027年2月29日") { XCTFail("Invalid date") }
    }

    func testMealsAndShoppingRespectExclusions() {
        let blocks = answer("menu", "一週間の献立 魚なし 肉なし 時短")
        let meals = blocks.filter { if case .rows(_, _, false) = $0 { return true }; return false }
        XCTAssertEqual(meals.count, 7)
        XCTAssertTrue(blocks.contains { if case .rows(_, _, true) = $0 { return true }; return false })
        let plan = blocks.map(\.plainText).joined()
        XCTAssertFalse(plan.instantMatch("鶏|肉|豚|牛|ベーコン|鮭|さば|あじ|たら|ぶり"))
        let snack = answer("snack", "甘いもの食べたい")
        XCTAssertFalse(snack.map(\.plainText).joined().instantMatch("アイスクリーム|かき氷"))
        XCTAssertEqual(snack.count, 2)
    }

    func testLetterPackingAndFlashcards() {
        let letter = answer("letter", "田中さんに飲み会を断る")
        XCTAssertEqual(letter.count, 3)
        XCTAssertTrue(letter.first?.plainText.contains("田中さん\n\n飲み会の件") == true)
        let items = answer("pack", "2泊3日の温泉旅行").map(\.plainText).joined()
        XCTAssertTrue(items.contains("下着 2 組") && items.contains("温泉"))
        XCTAssertEqual(answer("cards", "単語カードにして apple=りんご, river=川"), [
            .cards([InstantCard(front: "apple", back: "りんご"), InstantCard(front: "river", back: "川")])
        ])
    }

    func testClocksAndBreathingBoundaries() {
        XCTAssertEqual(answer("clean", "").last, .clock(900))
        XCTAssertEqual(answer("timer", "1時間半"), [.clock(5400)])
        XCTAssertEqual(answer("timer", "2分30秒"), [.clock(150)])
        XCTAssertEqual(answer("timer", "カップラーメン"), [.clock(180)])
        if case .answer = friday.run("timer", "24時間1秒") { XCTFail("Length limit") }
        XCTAssertEqual(answer("breath", ""), [.clock(57, breathing: true)])
        XCTAssertEqual(InstantBreath(elapsed: 0).remaining, 4)
        XCTAssertEqual(InstantBreath(elapsed: 4).remaining, 7)
        XCTAssertEqual(InstantBreath(elapsed: 11).remaining, 8)
        XCTAssertEqual(InstantBreath(elapsed: 19).cycle, 2)
        XCTAssertEqual(InstantBreath(elapsed: 56).remaining, 1)
    }
}
