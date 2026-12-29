import XCTest
@testable import Noah

final class NoahTests: XCTestCase {
    func testRoutingIgnoresThirdPartyURL() throws {
        let remote = Data(#"{"items":[{"id":"a+b/c&d","name":"Test","summary":"Demo","external":true,"href":"https://wrong.example/"}],"nextCursor":"20.xyz","near":false}"#.utf8)
        let page = try JSONDecoder().decode(DirectoryPage.self,from:remote)
        let item = try XCTUnwrap(page.items.first)
        XCTAssertEqual(item.url.host,"avoado.si")
        XCTAssertEqual(item.url.path,"/noah")
        XCTAssertEqual(URLComponents(url:item.url,resolvingAgainstBaseURL:false)?.queryItems?.first?.name,"project")
        XCTAssertTrue(item.url.absoluteString.contains("%2B"))
        XCTAssertEqual(URLComponents(url:item.url,resolvingAgainstBaseURL:false)?.queryItems?.first?.value,item.id)
        XCTAssertEqual(page.nextCursor,"20.xyz")
    }

    func testPagingAndSearch() {
        let query = Query(text:"C++ & 写真",topic:"media",newest:true)
        let url = query.url(cursor:"20.xyz")
        XCTAssertTrue(url.absoluteString.contains("C%2B%2B"))
        XCTAssertFalse(url.absoluteString.contains("homeVideos="))
        XCTAssertTrue(url.absoluteString.contains("cursor=20.xyz"))
        XCTAssertEqual(url.path,"/api/noah/discover")
        XCTAssertTrue(Query().url(cursor:nil).absoluteString.contains("homeVideos=1"))
    }
    func testApprovedMedia() {
        XCTAssertNotNil(NoahURL.media("/noah/assigned-clips/test.jpg"))
        for x in ["http://avoado.si/noah/a.png","https://fake.avoado.si/noah/test.jpg","//wrong.example/a.jpg","/noah/../a.png","/noah/test.html","/noah/x.png?email=1","https://evil@avoado.si/noah/x.png"] {
            XCTAssertNil(NoahURL.media(x))
        }
    }
    func testLocalAgentRoutes() {
        XCTAssertEqual(Set(Helper.all.map(\.id)).count,12)
        for h in Helper.all {
            XCTAssertEqual(h.id,h.card.localID)
            XCTAssertEqual(h.card.url.absoluteString, "https://avoado.si/noah?helper=" + h.id)
            XCTAssertNotNil(InstantExample.catalog[h.id])
        }
    }
    func testAgentVisibility() {
        XCTAssertFalse(Agent(id:"blocked",name:"NSFW",summary:"").isVisible)
        XCTAssertFalse(Agent(id:"dev.noah-akira.agent", name:"demo",summary:"").isVisible)
        XCTAssertTrue(Agent.examples.allSatisfy(\.isVisible))
    }
    func testEveValidationAndBoundedHistory() throws {
        let lines = (0..<18).map { ChatLine(role:$0.isMultiple(of:2) ? "user":"assistant", content:String($0)) }
        XCTAssertThrowsError(try RequestBody.context(lines,prompt:"   "))
        XCTAssertThrowsError(try RequestBody.context([],prompt:String(repeating:"🌷",count:3001)))
        let context = try RequestBody.context(lines,prompt:"相談")
        XCTAssertEqual(context.count,9)
        XCTAssertEqual(context.first?.content,"10")
        XCTAssertEqual(context.last?.role,"user")
    }
    @MainActor func testShelfPersistsAndProtectsFailures() throws {
        let folder = FileManager.default.temporaryDirectory.appending(path:UUID().uuidString)
        defer { try? FileManager.default.removeItem(at:folder) }
        let file = folder.appending(path:"shelf")
        let db = Shelf(file:file)
        let card = Agent.examples[0]
        db.toggle(card)
        db.viewed(card)
        db.viewed(card)
        XCTAssertTrue(Shelf(file:file).contains(card))
        XCTAssertEqual(db.recent.count,1)
        db.hide(card)
        XCTAssertFalse(db.visible(card))
        XCTAssertTrue(db.saved.isEmpty)
        db.toggle(card)
        XCTAssertTrue(db.visible(card))
        XCTAssertEqual(db.saved.count,1)
        let previous = Data("existing records".utf8)
        try previous.write(to:file)
        let unreadable = Shelf(file:file)
        unreadable.viewed(card)
        XCTAssertTrue(unreadable.failure)
        XCTAssertEqual(try Data(contentsOf:file),previous)
        unreadable.erase()
        XCTAssertTrue(Shelf(file:file).saved.isEmpty)
    }
}
