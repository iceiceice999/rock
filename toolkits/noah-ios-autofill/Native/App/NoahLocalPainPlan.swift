import Foundation
import JavaScriptCore

struct NoahLocalPainPlan: Codable, Equatable {
    struct Question: Codable, Equatable {
        struct Option: Codable, Equatable {
            let label: String
            let key: String
        }

        let text: String
        let options: [Option]
    }

    let verdictLine: String?
    let mvp: Bool?
    let question: Question?
    let declined: Bool
}

/// JavaScriptCoreに、esbuildで固定したevePainPlanだけを呼ばせる。
/// 文字・カード・結果は端末内で完結し、ネットワーク・保存・LLMを使わない。
@MainActor
final class NoahLocalPainPlanner {
    private let context: JSContext?
    private let function: JSValue?

    init(bundle: Bundle = .main) {
        let context = JSContext()
        context?.exceptionHandler = { _, exception in
            _ = exception?.toString()
        }
        if let url = bundle.url(forResource: "LocalPainPlan", withExtension: "js"),
           let script = try? String(contentsOf: url, encoding: .utf8) {
            context?.evaluateScript(script)
        }
        self.context = context
        self.function = context?.objectForKeyedSubscript("noahEvePainPlan")
    }

    func plan(_ text: String) -> NoahLocalPainPlan? {
        guard let function,
              let json = function.call(withArguments: [text])?.toString(),
              let data = json.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(NoahLocalPainPlan.self, from: data)
    }
}
