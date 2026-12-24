#if DEBUG && !PRODUCTION && targetEnvironment(simulator)
import XCTest
@testable import Noah

final class DebugMCPTests: XCTestCase {
    private let token = String(repeating:"a", count:64)

    @MainActor func testTransportIsBoundedAndAuthenticated() async {
        let server = DebugMCPServer(token: token)
        let host = "127.0.0.1:18765"
        let header = "POST /mcp HTTP/1.1\r\nHost: \(host)\r\nContent-Type: application/json\r\nContent-Length: 2\r\n"
        let auth = "Authorization: Bearer \(token)\r\n"
        func parse(_ head: String, _ body: String = "{}") -> DebugMCPServer.Parsed {
            server.parse(Data((head+"\r\n"+body).utf8))
        }
        XCTAssertEqual(parse(header + auth), .request(Data("{}".utf8)))
        XCTAssertEqual(parse(header), .failure(401))
        XCTAssertEqual(parse(header + auth + auth), .failure(400))
        XCTAssertEqual(parse(header + auth + "Origin: https://example.org\r\n"), .failure(403))
        XCTAssertEqual(parse(header.replacingOccurrences(of:host, with:"unknown") + auth), .failure(403))
        XCTAssertEqual(parse(header + auth + "Transfer-Encoding: chunked\r\n"), .failure(400))
        XCTAssertEqual(parse(header + auth, "{"), .incomplete)
        XCTAssertEqual(parse(header + auth, "{}{}"), .failure(400))
        XCTAssertEqual(parse(header + auth, String(repeating:"x",count:25000)), .failure(413))
    }

    @MainActor func testFixturesAreLocalAndScopedToTheCurrentInstance() async throws {
        let session = DebugMCP(token:token)
        XCTAssertNil(session.call(.state,args:[:]))
        session.activity(true)
        defer { session.activity(false) }
        let id = session.instance
        let args = ["instance_id":id]
        XCTAssertNil(session.call(.power,args:["plugged":true]))
        XCTAssertNil(session.call(.power,args:["instance_id":id,"plugged":0]))
        XCTAssertNil(session.call(.reset,args:["instance_id":id,"extra":true]))
        for tool: DebugMCP.Tool in [.power, .low, .thermal, .network] {
            let key = try XCTUnwrap(tool.field)
            let value = tool == .low || tool == .thermal
            XCTAssertNotNil(session.call(tool,args:["instance_id":id,key:value]))
            XCTAssertNotNil(session.fixture.reason(active:true))
            XCTAssertThrowsError(try session.answer(confirmed:false))
            XCTAssertNotNil(session.call(.reset,args:args))
        }
        XCTAssertNotNil(session.call(.wait,args:args))
        XCTAssertThrowsError(try session.answer(confirmed:false))
        _ = try session.answer(confirmed:true)
        XCTAssertNotNil(session.call(.stop,args:args))
        XCTAssertThrowsError(try session.answer(confirmed:true))
        XCTAssertEqual(session.fixture.checkpoint,1)
        XCTAssertNotNil(session.call(.recover,args:args))
        XCTAssertEqual(session.fixture.generation,2)
        XCTAssertEqual(session.fixture.checkpoint,1)
        XCTAssertNotNil(session.call(.response,args:["instance_id":id,"response":"timeout"]))
        XCTAssertThrowsError(try session.answer(confirmed:false))
        XCTAssertEqual(session.fixture.checkpoint,1)
        session.activity(false)
        XCTAssertNil(session.call(.reset,args:args))
        session.activity(true)
        XCTAssertNil(session.call(.reset,args:args))
        XCTAssertEqual(session.fixture.checkpoint,1)
    }
}
#endif
