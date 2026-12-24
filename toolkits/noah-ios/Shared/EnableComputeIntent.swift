import AppIntents

@available(iOS 18.0, *)
enum NoahDestination: String, AppEnum {
    case compute
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Noah"
    static var caseDisplayRepresentations: [NoahDestination: DisplayRepresentation] = [.compute: "みんなの計算"]
}

// Both targets include the OpenIntent. Execution belongs to the foreground app.
// Credentials and the participation flag never move into the widget process.
@available(iOS 18.0, *)
struct EnableComputeIntent: OpenIntent {
    static var title: LocalizedStringResource = "みんなの計算をオンにする"
    static var openAppWhenRun: Bool = true
    static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication
    @Parameter(title: "画面") var target: NoahDestination

    init() { target = .compute }

    @MainActor func perform() async throws -> some IntentResult {
        #if !CONTROL_EXTENSION
        ComputeManager.shared.open(fromControl:true)
        #endif
        return .result()
    }
}
