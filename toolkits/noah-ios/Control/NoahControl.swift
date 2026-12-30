import SwiftUI
import WidgetKit
import AppIntents

@main
struct NoahControls: WidgetBundle {
    var body: some Widget {
        EveTalkWidget()
        ComputeControl()
    }
}

struct ComputeControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind:"si.avoado.noah.control.compute") {
            ControlWidgetButton(action:EnableComputeIntent()) {
                Label("みんなの計算", systemImage:"atom")
            }
            .tint(.mint)
        }
        .displayName("みんなの計算")
        .description("Noahを開き、みんなの計算への参加をオンにします。初回は規約をご確認ください。")
    }
}
