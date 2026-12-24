#if DEBUG && !PRODUCTION && targetEnvironment(simulator)
import Foundation
import UIKit

/// Local fixtures for one app process. Never read credentials, conversation text
/// or production job records. Deliberately no tool for granting consent.
@MainActor final class DebugMCP {
    typealias Object = [String: Any]
    static let shared: DebugMCP? = {
        guard let token = ProcessInfo.processInfo.environment["NOAH_MCP_TOKEN"],
              (32...128).contains(token.utf8.count),
              token.utf8.allSatisfy({ (33...126).contains($0) }) else { return nil }
        return DebugMCP(token: token)
    }()

    private let server: DebugMCPServer
    private(set) var active = false
    private(set) var instance = UUID().uuidString
    private(set) var fixture = Fixture()
    var onChange: (() -> Void)?

    init(token: String) {
        server = DebugMCPServer(token: token)
    }

    func activity(_ foreground: Bool) {
        guard active != foreground else { return }
        active = foreground
        instance = UUID().uuidString
        if foreground {
            server.start { [weak self] data in
                guard let self, self.active, UIApplication.shared.applicationState == .active else { return nil }
                return self.rpc(data)
            }
        } else {
            server.stop()
        }
    }

    struct Fixture {
        var plugged = true, wifi = true, lowPower = false, hot = false
        var response = "success"
        var approval = false, workerFailed = false
        var checkpoint = 0
        var generation = 1
        var blocked: String? {
            if approval { return "waiting_for_approval" }
            if workerFailed { return "worker_stopped" }
            if !wifi { return "offline" }
            if !plugged || lowPower || hot { return "paused" }
            return nil
        }

        @MainActor func reason(active: Bool) -> String? {
            ComputeManager.reason(active: active, plugged: plugged, wifi: wifi, lowPower: lowPower, hot: hot)
        }
    }

    func answer(confirmed: Bool) throws -> ChatAnswer {
        guard active else { throw LinkFailure.unavailable }
        if fixture.approval {
            guard confirmed else { throw LinkFailure.confirm("シミュレータのテスト依頼を続けますか？") }
            fixture.approval = false
        }
        guard fixture.blocked == nil else { throw LinkFailure.unavailable }
        switch fixture.response {
        case "failure": throw LinkFailure.invalid
        case "timeout": throw URLError(.timedOut)
        default:
            fixture.checkpoint += 1
            return ChatAnswer(reply: "テスト応答 \(fixture.checkpoint)", plan: nil, ownerScope: "simulator-only")
        }
    }

    private var snapshot: Object {
        ["instance_id": instance, "source": "simulator_fixture", "plugged": fixture.plugged,
         "wifi": fixture.wifi, "low_power": fixture.lowPower, "hot": fixture.hot,
         "gate": fixture.reason(active: active) ?? "ready", "response": fixture.response,
         "job": ["checkpoint": fixture.checkpoint, "generation": fixture.generation,
                 "state": fixture.blocked ?? "ready", "approval_pending": fixture.approval] as Object]
    }

    enum Tool: String, CaseIterable {
        case state = "get_debug_state", checkpoint = "get_job_checkpoint"
        case power = "set_battery_state", network = "set_network_state"
        case low = "set_low_power_mode", thermal = "set_thermal_state"
        case response = "mock_agent_response", stop = "simulate_worker_failure"
        case recover = "restart_simulated_worker", wait = "simulate_approval_wait"
        case reset = "reset_debug_state"

        var field: String? {
            switch self {
            case .power: "plugged"
            case .network: "wifi"
            case .low: "low_power"
            case .thermal: "hot"
            case .response: "response"
            default: nil
            }
        }
        var reads: Bool { self == .state || self == .checkpoint }
        var schema: Object {
            var props: Object = [:]
            if !reads { props["instance_id"] = ["type": "string"] }
            if let field { props[field] = ["type": "boolean"] }
            if self == .response { props["response"] = ["type": "string", "enum": ["success","failure","timeout"]] as Object }
            let input: Object = ["type": "object", "properties": props,
                                 "required": props.keys.sorted(), "additionalProperties": false]
            return ["name": rawValue, "inputSchema": input, "annotations": ["readOnlyHint": reads],
                    "description": reads ? "Read simulator-only state and instance_id." :
                        "Change only the simulator fixture. Supply the current instance_id from get_debug_state."]
        }
    }

    func call(_ tool: Tool, args: Object) -> Object? {
        guard active else { return nil }
        if tool.reads { return args.isEmpty ? snapshot : nil }
        guard args["instance_id"] as? String == instance,
              args.count == (tool.field == nil ? 1 : 2) else { return nil }
        if let key = tool.field, tool != .response {
            guard let flag = args[key] as? NSNumber, CFGetTypeID(flag) == CFBooleanGetTypeID() else { return nil }
            switch tool {
            case .power: fixture.plugged = flag.boolValue
            case .network: fixture.wifi = flag.boolValue
            case .low: fixture.lowPower = flag.boolValue
            case .thermal: fixture.hot = flag.boolValue
            default: return nil
            }
        } else {
            switch tool {
            case .response:
                guard let value = args["response"] as? String,
                      ["success","failure","timeout"].contains(value) else { return nil }
                fixture.response = value
            case .stop: fixture.workerFailed = true
            case .recover:
                guard fixture.workerFailed else { return nil }
                fixture.workerFailed = false
                fixture.generation += 1
            case .wait: fixture.approval = true
            case .reset: fixture = Fixture()
            default: return nil
            }
        }
        onChange?()
        return snapshot
    }

    func rpc(_ data: Data) -> DebugMCPServer.Response {
        var id: Any = NSNull()
        func reply(_ key: String, _ value: Object) -> DebugMCPServer.Response {
            let data = try? JSONSerialization.data(withJSONObject: ["jsonrpc":"2.0", "id":id, key:value] as Object)
            return .init(status: 200, body: data ?? Data())
        }
        func fail(_ code: Int, _ message: String) -> DebugMCPServer.Response {
            reply("error", ["code":code, "message":message])
        }
        guard active else { return .init(status: 403) }
        guard let object = try? JSONSerialization.jsonObject(with: data) else { return fail(-32700, "Parse error") }
        guard let req = object as? Object, req["jsonrpc"] as? String == "2.0",
              let method = req["method"] as? String, req["params"] == nil || req["params"] is Object
        else { return fail(-32600, "Invalid request") }
        if method == "notifications/initialized", req["id"] == nil { return .init(status: 202) }
        guard let key = req["id"], key is String || ((key as? NSNumber).map { CFGetTypeID($0) != CFBooleanGetTypeID() } == true)
        else { return fail(-32600, "Invalid id") }
        id = key
        let params = req["params"] as? Object ?? [:]
        switch method {
        case "initialize":
            return reply("result", ["protocolVersion":"2025-03-26", "capabilities":["tools":Object()],
                                    "serverInfo":["name":"noah-simulator","version":"1.0"]])
        case "ping": return reply("result", [:])
        case "tools/list": return reply("result", ["tools":Tool.allCases.map(\.schema)])
        case "tools/call":
            guard let name = params["name"] as? String, let tool = Tool(rawValue: name),
                  params["arguments"] == nil || params["arguments"] is Object,
                  let result = call(tool, args: params["arguments"] as? Object ?? [:]),
                  let bytes = try? JSONSerialization.data(withJSONObject: result)
            else { return fail(-32602, "Check tool, arguments and current simulator instance_id") }
            return reply("result", ["content":[["type":"text","text":String(decoding:bytes,as:UTF8.self)]]])
        default: return fail(-32601, "Method not found")
        }
    }
}
#endif
