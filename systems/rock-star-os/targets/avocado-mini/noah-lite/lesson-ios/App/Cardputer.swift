import CoreBluetooth
import Combine

// A new manager and connection for each transfer. No background restoration,
// stored peripheral identifier, retry, or channel for controlling the panel.
final class Cardputer: NSObject, ObservableObject, CBCentralManagerDelegate, CBPeripheralDelegate {
    private static let service = CBUUID(string: "575ef811-4281-4d8c-9187-e56e93ff7970")
    private static let input = CBUUID(string: "575ef812-4281-4d8c-9187-e56e93ff7970")
    private static let gate = CBUUID(string: "575ef813-4281-4d8c-9187-e56e93ff7970")

    enum Phase { case idle, connecting, ready, sending }
    @Published private(set) var phase = Phase.idle
    @Published private(set) var status = ""
    @Published private(set) var review: Note?
    @Published var enteredCode = false

    private var manager: CBCentralManager?
    private var peer: CBPeripheral?
    private var output: CBCharacteristic?
    private var gate: CBCharacteristic?
    private var index = 0
    private var deadline: Timer?

    func connect(_ note: Note) {
        guard phase == .idle else { return }
        enteredCode = false
        review = note
        phase = .connecting
        status = "Eve Note を探しています"
        manager = CBCentralManager(delegate: self, queue: .main)
        deadline = Timer.scheduledTimer(withTimeInterval: 85, repeats: false) { [weak self] _ in
            self?.close("時間切れです。本体の画面を確認してください。")
        }
    }

    func close(_ message: String = "") {
        deadline?.invalidate()
        deadline = nil
        manager?.delegate = nil
        if manager?.isScanning == true { manager?.stopScan() }
        peer?.delegate = nil
        if let peer, manager?.state == .poweredOn { manager?.cancelPeripheralConnection(peer) }
        manager = nil
        peer = nil
        output = nil
        gate = nil
        index = 0
        review = nil
        enteredCode = false
        phase = .idle
        status = message
    }

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        guard central === manager else { return }
        switch central.state {
        case .poweredOn:
            if peer == nil { central.scanForPeripherals(withServices: [Self.service]) }
        case .unknown, .resetting: break
        default: close("Bluetooth の許可と電源を確認してください。")
        }
    }

    func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral,
                        advertisementData: [String: Any], rssi RSSI: NSNumber) {
        guard central === manager, peer == nil,
              advertisementData[CBAdvertisementDataLocalNameKey] as? String == "Eve Note" else { return }
        central.stopScan()
        peer = peripheral
        peripheral.delegate = self
        status = "iPhone のペアリング画面に本体の6桁を入力してください。"
        central.connect(peripheral)
    }

    func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        guard central === manager, peer === peripheral else { return }
        peripheral.discoverServices([Self.service])
    }

    func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral,
                        error: Error?) {
        guard central === manager, peer === peripheral else { return }
        close("接続できません。本体で受信を開始してください。")
    }

    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral,
                        error: Error?) {
        guard central === manager, peer === peripheral else { return }
        close("接続が切れました。再送の前に本体の画面を確認してください。")
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        guard peer === peripheral, phase == .connecting else { return }
        guard error == nil, let service = peripheral.services?.first(where: { $0.uuid == Self.service })
        else { close("Eve Note を確認できません。"); return }
        peripheral.discoverCharacteristics([Self.input, Self.gate], for: service)
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService,
                    error: Error?) {
        guard peer === peripheral, phase == .connecting, service.uuid == Self.service else { return }
        guard error == nil, let chars = service.characteristics,
              let input = chars.first(where: { $0.uuid == Self.input && $0.properties.contains(.write) }),
              let gate = chars.first(where: { $0.uuid == Self.gate && $0.properties.contains(.read) }),
              peripheral.maximumWriteValueLength(for: .withResponse) >= 20
        else { close("本体の受信機能を確認できません。"); return }
        self.gate = gate
        output = input
        // The encrypted read starts pairing before any user text is sent.
        peripheral.readValue(for: gate)
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic,
                    error: Error?) {
        guard peer === peripheral, characteristic === gate, phase == .connecting else { return }
        guard error == nil, characteristic.value == Data([1]) else {
            close("接続を確認できません。本体からやり直してください。")
            return
        }
        enteredCode = false
        status = "番号の入力画面が出なかった場合は取り消してください。"
        phase = .ready
    }

    func sendOnce() {
        guard phase == .ready, enteredCode else { return }
        phase = .sending
        status = "文字を送っています"
        writeNext()
    }

    private func writeNext() {
        guard let review, let peer, peer.state == .connected, let output else {
            close("接続が切れました。本体の画面を確認してください。")
            return
        }
        peer.writeValue(review.packets[index], for: output, type: .withResponse)
    }

    func peripheral(_ peripheral: CBPeripheral, didWriteValueFor characteristic: CBCharacteristic,
                    error: Error?) {
        guard peer === peripheral, characteristic === output, phase == .sending, let review else { return }
        guard error == nil else { close("送信を確認できません。本体の画面を確認してください。"); return }
        index += 1
        if index == review.packets.count {
            close("文字を送りました。本体で届いた文を確認して Enter、手順を確認してもう一度 Enter で保存します。")
        } else {
            writeNext()
        }
    }
}
