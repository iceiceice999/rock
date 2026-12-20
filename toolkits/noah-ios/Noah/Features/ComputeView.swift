import SwiftUI
import UIKit

struct ComputeView: View {
    @Bindable var compute: ComputeManager
    @Environment(\.openURL) private var openURL
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var lineSettings = false
    @State private var showSteps = false

    private var stateTitle: String {
        if compute.running { return "計算中" }
        return compute.enabled ? "オン" : "オフ"
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 20) {
                participation
                reminders
                if compute.pool?.phase != .signedOut { lineButton }
            }
            .frame(maxWidth: 560)
            .padding(.horizontal, 18)
            .padding(.vertical, 16)
            .frame(maxWidth: .infinity)
        }
        .background(Color.canvas.ignoresSafeArea())
        .navigationTitle("みんなの計算")
        .navigationBarTitleDisplayMode(.inline)
        .tint(.sea)
        .sheet(isPresented:$lineSettings, onDismiss: { compute.resume() }) {
            LineSettings()
        }
        .onAppear { compute.resume() }
        .onDisappear { compute.pause() }
        .confirmationDialog("みんなの計算に参加しますか？", isPresented:$compute.needsConsent, titleVisibility:.visible) {
            Button("同意して参加する") { compute.accept() }
            Button("キャンセル",role:.cancel) {}
        } message: {
            Text("計算共有の規約に沿って、このiPhoneの処理能力をほかの利用者と運営の仕事に貸します。通信と電力を使います。次からは右スライドかコントロールでオンになります。")
        }
        .sensoryFeedback(.selection, trigger: compute.enabled)
        .onChange(of: compute.reminders) { _, on in
            if on {
                withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.2)) { showSteps = true }
            }
        }
    }

    private var participation: some View {
        VStack(spacing: 15) {
            HStack {
                Label(compute.connected ? "充電器に接続中" : "充電器は未接続",
                      systemImage: compute.connected ? "battery.100.bolt" : "powerplug")
                    .foregroundStyle(.secondary)
                Spacer(minLength: 8)
                Label(stateTitle, systemImage: compute.running ? "waveform" : "power")
                    .foregroundStyle(compute.enabled ? Color.sea : Color.white)
                    .accessibilityIdentifier("compute-state")
            }
            .font(.subheadline.weight(.medium))

            ComputeBuddy(active: compute.running)
            HStack(spacing: 4) {
                Text(compute.enabled ? "ご協力ありがとうございます" : "オンにしていいですか？")
                    .font(.title3.bold())
                    .multilineTextAlignment(.center)
                if !compute.enabled { HopefulFace().accessibilityHidden(true) }
            }
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(.isHeader)

            Text(compute.detail)
                .font(.subheadline)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            Text("この画面を開いている間だけ、充電中にWi-Fiで計算します。閉じると一時停止します。")
                .font(.footnote)
                .foregroundStyle(.secondary)
                .frame(maxWidth: .infinity, alignment: .leading)
            Link("計算共有の規約", destination:NoahURL.make("/noah/terms/compute-sharing"))
                .font(.subheadline).frame(minHeight:44)
            if let browser = compute.browser {
                ParticipantStatus(page:browser).id(ObjectIdentifier(browser)).frame(height:40).clipShape(RoundedRectangle(cornerRadius:10))
            }
            if !compute.status.isEmpty {
                Text(compute.status)
                    .font(.subheadline.weight(.medium))
                    .multilineTextAlignment(.center)
                    .foregroundStyle(compute.running ? Color.sea : Color.white)
                    .accessibilityIdentifier("compute-status")
            }
            if compute.enabled {
                Button {
                    compute.stop()
                } label: {
                    Label("停止してオフにする", systemImage: "stop.fill")
                        .font(.headline)
                        .foregroundStyle(Color.canvas)
                        .frame(maxWidth: .infinity, minHeight: 56)
                        .background(Color.sea, in: Capsule())
                }
                .accessibilityIdentifier("compute-stop")
            } else {
                ComputeSlide { compute.start() }
            }
            if compute.pool?.phase == .signedOut {
                lineButton
            }
            if compute.completed > 0 {
                Label("今日の合格　\(compute.completed)件", systemImage: "checkmark.circle.fill")
                    .font(.subheadline.monospacedDigit())
                    .foregroundStyle(Color.sea)
                    .contentTransition(.numericText())
            }
        }
        .padding(18)
        .background {
            RoundedRectangle(cornerRadius: 26, style: .continuous)
                .fill(Color.panel)
                .overlay {
                    RoundedRectangle(cornerRadius: 26, style: .continuous)
                        .fill(RadialGradient(colors: [Color.sea.opacity(0.10), .clear],
                                             center: .init(x: 0.5, y: 0.23), startRadius: 5, endRadius: 175))
                }
        }
    }

    private var lineButton: some View {
        Button {
            compute.pause()
            lineSettings = true
        } label: {
            Label("登録済みのeSIMを確認", systemImage:"simcard")
                .font(.subheadline.bold()).frame(minHeight:44)
        }
        .accessibilityIdentifier("compute-line")
    }

    private var reminders: some View {
        VStack(alignment: .leading, spacing: 12) {
            Toggle(isOn: Binding(get: { compute.reminders }, set: { compute.setReminders($0) })) {
                Label("充電時に通知する", systemImage: "bell.badge")
                    .font(.headline)
            }
            .frame(minHeight: 44)
            .accessibilityIdentifier("compute-reminders")
            Text("参加がオフのときだけ、充電を始めるとお知らせします。通知を開いて右にスライドするまで、計算は始まりません。")
                .font(.subheadline)
                .foregroundStyle(.secondary)
            if compute.notificationDenied {
                Text("iPhoneの設定で、Noahの通知を許可してください。")
                    .font(.subheadline).foregroundStyle(Color.amber)
                Button {
                    if let url = URL(string: UIApplication.openNotificationSettingsURLString) { openURL(url) }
                } label: {
                    Label("通知設定を開く", systemImage: "arrow.up.right.square")
                        .frame(minHeight: 44)
                }
            }
            Divider()
            Text("Noahを閉じているときにも通知を受け取るには、初回に次の設定が必要です。")
                .font(.footnote).foregroundStyle(.secondary)
            DisclosureGroup(isExpanded: $showSteps) {
                VStack(alignment: .leading, spacing: 15) {
                    step(1, "「ショートカット」アプリで「オートメーション」を開き、「＋」または「新規オートメーション」をタップします。")
                    step(2, "「充電器」で「接続されている」を選び、すぐに実行する設定で「次へ」をタップします。")
                    step(3, "空のオートメーションを作り、Noahの「充電時にみんなの計算を確認」を追加して保存します。")
                    step(4, "次の充電時に通知をタップし、Noahで丸いボタンを右端までスライドします。")
                }
                .padding(.top, 8)
            } label: {
                Label("ショートカットの設定方法", systemImage: "square.stack.3d.up")
                    .font(.subheadline.bold())
                    .frame(minHeight: 44)
            }
            .accessibilityIdentifier("compute-steps")
            if #available(iOS 18, *) {
                Text("コントロールセンターを長押しし、「コントロールを追加」でNoahを検索。「みんなの計算」を選ぶと、次からはタップでオンにできます。")
                    .font(.footnote).foregroundStyle(.secondary)
            }
        }
        .padding(18)
        .background(Color.panel, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
    }

    private func step(_ number: Int, _ text: String) -> some View {
        HStack(alignment: .top, spacing: 11) {
            Text("\(number)").font(.footnote.bold())
                .frame(width: 25, height: 25)
                .background(Color.sea.opacity(0.1), in: Circle())
                .foregroundStyle(Color.sea)
            Text(text).font(.subheadline).fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .combine)
    }
}

// Only the handle accepts a drag. Scrolling past the track must never opt someone in.
private struct ComputeSlide: View {
    let start: () -> Void
    @GestureState private var distance: CGFloat = 0
    @State private var incomplete = false

    var body: some View {
        VStack(spacing: 8) {
            GeometryReader { proxy in
                let travel = max(1, proxy.size.width - 64)
                let offset = min(travel, max(0, distance))
                let fraction = offset / travel
                ZStack(alignment: .leading) {
                    Capsule().fill(Color.canvas)
                        .overlay { Capsule().strokeBorder(Color.sea.opacity(0.32), lineWidth: 1) }
                    Capsule().fill(Color.sea.opacity(0.14)).frame(width: offset + 64)
                    Text("右にスライドでオン")
                        .lineLimit(1).minimumScaleFactor(0.76)
                        .foregroundStyle(Color.sea)
                        .padding(.leading, 63).padding(.trailing, 12)
                        .frame(maxWidth: .infinity)
                        .font(Font.subheadline.bold())
                        .opacity(Double(max(0, 1 - 2 * fraction)))
                    Image(systemName: fraction >= 0.88 ? "checkmark" : "arrow.right")
                        .font(.title3.bold()).foregroundStyle(Color.canvas)
                        .frame(width: 54, height: 54)
                        .background(Color.sea, in: Circle())
                        .contentShape(Circle())
                        .offset(x: offset + 5)
                        .gesture(
                            DragGesture(minimumDistance: 4, coordinateSpace: .global)
                                .updating($distance) { drag, value, _ in value = drag.translation.width }
                                .onEnded { drag in
                                    let x = drag.translation.width
                                    if x >= travel * 0.88 && abs(drag.translation.height) < x {
                                        incomplete = false
                                        start()
                                    } else { incomplete = true }
                                }
                        )
                }
            }
            .frame(height: 64)
            .environment(\.layoutDirection, .leftToRight)
            .accessibilityRepresentation {
                Button("みんなの計算をオンにする", action: start)
                    .accessibilityHint("このiPhoneで計算への参加を開始します")
                    .accessibilityIdentifier("compute-start")
            }
            if incomplete {
                Text("矢印を右端まで動かしてから、指を離してください。")
                    .font(.footnote).foregroundStyle(.secondary)
            }
        }
    }
}

private struct ComputeBuddy: View {
    let active: Bool

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 4).fill(Color.sea)
                .frame(width: 8, height: 21).offset(x: 49)
            RoundedRectangle(cornerRadius: 21, style: .continuous)
                .fill(LinearGradient(colors: [Color.sea, Color.sea.opacity(0.77)],
                                     startPoint: .topLeading, endPoint: .bottomTrailing))
                .frame(width: 93, height: 65)
            HStack(spacing: 25) {
                ForEach(0..<2, id: \.self) { _ in
                    Capsule().fill(Color.canvas).frame(width: 7, height: active ? 7 : 11)
                }
            }.offset(y: -5)
            Path { path in
                path.move(to: CGPoint(x: 1, y: 1))
                path.addQuadCurve(to: CGPoint(x: 15, y: 1), control: CGPoint(x: 8, y: 11))
            }.stroke(Color.canvas, style: StrokeStyle(lineWidth: 3, lineCap: .round))
                .frame(width: 16, height: 10).offset(y: 10)
            Image(systemName: active ? "bolt.fill" : "sparkles")
                .font(.title2).foregroundStyle(Color.amber).offset(x: -62, y: -23)
            Image(systemName: "sparkle").font(.footnote).foregroundStyle(Color.sea).offset(x: 63, y: 21)
        }
        .frame(width: 160, height: 82)
        .accessibilityHidden(true)
    }
}

// Vector artwork also renders when a Simulator runtime lacks Apple Color Emoji.
private struct HopefulFace: View {
    @ScaledMetric(relativeTo: .title3) private var size: CGFloat = 25
    var body: some View {
        Canvas { context, bounds in
            context.scaleBy(x: bounds.width / 32, y: bounds.height / 32)
            let face = Path(ellipseIn: CGRect(x: 0, y: 0, width: 32, height: 32))
            context.fill(face, with: .linearGradient(Gradient(colors: [
                Color(red: 1, green: 0.92, blue: 0.44), .orange
            ]), startPoint: CGPoint(x: 16, y: 0), endPoint: CGPoint(x: 16, y: 32)))
            let ink = Color(red: 0.21, green: 0.13, blue: 0.09)
            for x: CGFloat in [9, 23] {
                func oval(_ dx: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ color: Color) {
                    let rect = CGRect(x: x + dx - w / 2, y: y, width: w, height: h)
                    context.fill(Path(ellipseIn: rect), with: .color(color))
                }
                oval(x < 16 ? -2 : 2, 18, 8, 4, Color.pink.opacity(0.38))
                oval(0, 8.5, 9, 11, ink)
                oval(-1.3, 10, 3.7, 3.7, .white)
                oval(2, 13, 1.6, 1.6, .white)
                oval(0, 16, 9, 4, .cyan)
                oval(-0.4, 16.3, 6.6, 1.5, Color.white.opacity(0.95))
            }
            var smile = Path()
            smile.move(to: CGPoint(x: 11.5, y: 23))
            smile.addQuadCurve(to: CGPoint(x: 20.5, y: 23), control: CGPoint(x: 16, y: 27.7))
            context.stroke(smile, with: .color(ink), style: .init(lineWidth: 1.9, lineCap: .round))
        }
        .frame(width: size, height: size)
    }
}
