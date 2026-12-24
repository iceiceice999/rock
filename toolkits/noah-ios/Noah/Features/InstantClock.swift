import SwiftUI
import UIKit

struct InstantBreath {
    let cycle: Int
    let instruction: String
    let remaining: Int

    init(elapsed: Int) {
        let second = max(0, min(56, elapsed))
        cycle = second / 19 + 1
        switch second % 19 {
        case 0..<4:
            instruction = "吸って"
            remaining = 4 - second % 19
        case 4..<11:
            instruction = "止めて"
            remaining = 11 - second % 19
        default:
            instruction = "吐いて"
            remaining = 19 - second % 19
        }
    }
}

struct InstantClock: View {
    let seconds: Int
    let breathing: Bool

    @Environment(\.scenePhase) private var scene
    @State private var started: ContinuousClock.Instant?
    @State private var carried: Duration = .zero
    @State private var elapsed = 0

    private var finished: Bool { elapsed >= seconds }
    private var step: InstantBreath { InstantBreath(elapsed: elapsed) }
    private var buttonText: String {
        if started != nil { return "一時停止" }
        if finished { return "もう一度" }
        return carried == .zero ? "スタート" : "再開"
    }

    private var readout: String {
        if finished { return "おしまい" }
        if breathing { return "\(step.remaining)秒" }
        let left = seconds - elapsed
        if left >= 3600 { return String(format: "%d:%02d:%02d", left / 3600, left / 60 % 60, left % 60) }
        return String(format: "%02d:%02d", left / 60, left % 60)
    }

    var body: some View {
        VStack(spacing: 14) {
            if breathing {
                Text("4秒吸う ・ 7秒止める ・ 8秒吐く")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
            VStack(spacing: 8) {
                if breathing && !finished {
                    Text("\(step.cycle) / 3 回目").foregroundStyle(.secondary)
                    Text(step.instruction).font(.title.bold())
                }
                Text(readout)
                    .font(.system(.largeTitle, design: .rounded, weight: .bold))
                    .monospacedDigit()
                    .foregroundStyle(.tint)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                ProgressView(value: Double(elapsed), total: Double(seconds))
                    .accessibilityHidden(true)
            }
            .accessibilityElement(children: .combine)
            Button {
                if started != nil {
                    pause()
                } else {
                    if finished { reset() }
                    started = ContinuousClock().now
                    if breathing { announce(step.instruction) }
                }
            } label: {
                Label(buttonText, systemImage: started == nil ? "play.fill" : "pause.fill")
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .font(.headline)
                    .foregroundStyle(.black)
            }
            .buttonStyle(.borderedProminent)
            Button(action: reset) { Text("リセット").frame(minHeight: 44) }
                .disabled(started == nil && carried == .zero && elapsed == 0)
            Text("この画面を閉じると終了します。ほかのアプリに移ると一時停止します。")
                .font(.footnote)
                .foregroundStyle(.secondary)
            if breathing {
                Text("無理のない範囲で、苦しいときは中止してください。")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
        }
        .task(id: started) {
            guard let anchor = started else { return }
            // Sleep only until the next whole-second boundary. Avoid drift after a delayed wake.
            let origin = anchor - carried
            while !Task.isCancelled && started == anchor {
                let next = origin + .seconds(elapsed + 1)
                do { try await ContinuousClock().sleep(until: next) }
                catch { return }
                guard !Task.isCancelled, started == anchor else { return }
                let previous = step.instruction
                elapsed = min(seconds, Int(origin.duration(to: ContinuousClock().now).components.seconds))
                if finished {
                    started = nil
                    announce("おしまい")
                } else if breathing && step.instruction != previous {
                    announce(step.instruction)
                }
            }
        }
        .onChange(of: scene) { _, state in
            if state != .active { pause() }
        }
        .sensoryFeedback(.success, trigger: finished) { _, done in done }
    }

    private func pause() {
        guard let anchor = started else { return }
        carried += anchor.duration(to: ContinuousClock().now)
        elapsed = min(seconds, Int(carried.components.seconds))
        started = nil
    }

    private func reset() {
        started = nil
        carried = .zero
        elapsed = 0
    }

    private func announce(_ value: String) {
        UIAccessibility.post(notification: .announcement, argument: value)
    }
}
