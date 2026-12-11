import AppIntents

@available(iOS 18.0, *)
enum NoahOpenDestination: String, AppEnum {
    case speak

    static var typeDisplayRepresentation: TypeDisplayRepresentation {
        TypeDisplayRepresentation(name: "Noahの画面")
    }

    static var caseDisplayRepresentations: [NoahOpenDestination: DisplayRepresentation] {
        [.speak: DisplayRepresentation(title: "押して話す")]
    }
}

/// Control は押下・離上の組を返せないため、アプリ内の hold-to-speak 画面を開くだけにする。
@available(iOS 18.0, *)
struct NoahOpenSpeakIntent: OpenIntent {
    static var title: LocalizedStringResource = "Noahを開く"
    static var openAppWhenRun = true

    @Parameter(title: "画面")
    var target: NoahOpenDestination

    init() {
        target = .speak
    }

    func perform() async throws -> some IntentResult {
        .result()
    }
}
