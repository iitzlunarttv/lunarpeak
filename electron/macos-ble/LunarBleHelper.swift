import Foundation
import CoreBluetooth

// LunarPeak Native macOS CoreBluetooth Helper
// Communicates with Electron main process via newline-delimited JSON on stdin/stdout.
// Bypasses Chromium/Electron's broken macOS 15-27 Web Bluetooth shim by calling Apple CoreBluetooth directly.

let PUFFCO_SERVICE_UUIDS: [CBUUID] = [
    CBUUID(string: "e276967f-ea8a-478a-a92e-d78f5dd15dd5"), // LORAX
    CBUUID(string: "06caf9c0-74d3-454f-9be9-e30cd999c17a"), // Legacy Peak Pro
    CBUUID(string: "420b9b40-457d-4abe-a3bf-71609d79581b"), // PUP
    CBUUID(string: "1d14d6ee-fd63-4fa1-bfa4-8f47b42119f0"), // OTA
]
let PUFFCO_SERVICE_SET: Set<String> = Set(PUFFCO_SERVICE_UUIDS.map { $0.uuidString.lowercased() })

final class BleController: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
    private let queue = DispatchQueue(label: "com.iitzlunarttv.lunarpeak.ble")
    private let stdoutLock = NSLock()
    private var central: CBCentralManager!

    private var peripherals: [String: CBPeripheral] = [:]
    private var activePeripheral: CBPeripheral?
    private var activeDeviceId: String?
    private var charMap: [String: CBCharacteristic] = [:] // "svc|char" -> CBCharacteristic

    private var wantScan = false
    private var pendingConnectReqId: String?
    private var pendingServiceDiscoverCount = 0
    private var pendingReads: [String: [String]] = [:]      // "svc|char" -> [reqId]
    private var pendingWrites: [String: [String]] = [:]     // "svc|char" -> [reqId]
    private var pendingSubscribes: [String: [String]] = [:] // "svc|char" -> [reqId]

    override init() {
        super.init()
        central = CBCentralManager(delegate: self, queue: queue, options: [
            CBCentralManagerOptionShowPowerAlertKey: true
        ])
    }

    private func sendJSON(_ obj: [String: Any]) {
        guard JSONSerialization.isValidJSONObject(obj),
              let data = try? JSONSerialization.data(withJSONObject: obj, options: []),
              let line = String(data: data, encoding: .utf8) else { return }
        stdoutLock.lock()
        FileHandle.standardOutput.write((line + "\n").data(using: .utf8)!)
        stdoutLock.unlock()
    }

    private func replyOk(_ reqId: String, data: Any = [:]) {
        sendJSON(["reqId": reqId, "ok": true, "data": data])
    }

    private func replyErr(_ reqId: String, _ message: String) {
        sendJSON(["reqId": reqId, "ok": false, "error": message])
    }

    private func emitEvent(_ payload: [String: Any]) {
        var out = payload
        out["event"] = true
        sendJSON(out)
    }

    private func stateString(_ st: CBManagerState) -> String {
        switch st {
        case .poweredOn: return "poweredOn"
        case .poweredOff: return "poweredOff"
        case .unauthorized: return "unauthorized"
        case .unsupported: return "unsupported"
        case .resetting: return "resetting"
        default: return "unknown"
        }
    }

    private func charKey(_ svc: String, _ ch: String) -> String {
        return "\(svc.lowercased())|\(ch.lowercased())"
    }

    func handleCommand(_ msg: [String: Any]) {
        queue.async { [weak self] in
            self?._handleCommand(msg)
        }
    }

    private func _handleCommand(_ msg: [String: Any]) {
        let reqId = msg["reqId"] as? String ?? ""
        let cmd = msg["cmd"] as? String ?? ""

        switch cmd {
        case "getState":
            replyOk(reqId, data: ["state": stateString(central.state)])

        case "startScan":
            wantScan = true
            let st = stateString(central.state)
            if central.state == .poweredOn {
                beginCoreBluetoothScan()
            }
            replyOk(reqId, data: ["state": st])

        case "stopScan":
            wantScan = false
            if central.state == .poweredOn {
                central.stopScan()
            }
            replyOk(reqId)

        case "connect":
            guard let deviceId = msg["deviceId"] as? String else {
                replyErr(reqId, "Missing deviceId")
                return
            }
            guard central.state == .poweredOn else {
                replyErr(reqId, "Bluetooth is \(stateString(central.state)). Enable Bluetooth in macOS System Settings.")
                return
            }
            var target = peripherals[deviceId]
            if target == nil, let uuid = UUID(uuidString: deviceId) {
                let retrieved = central.retrievePeripherals(withIdentifiers: [uuid])
                if let p = retrieved.first {
                    peripherals[deviceId] = p
                    target = p
                }
            }
            guard let peripheral = target else {
                replyErr(reqId, "Device not found. Run a fresh scan and select your Puffco again.")
                return
            }
            wantScan = false
            central.stopScan()

            if let prev = activePeripheral, prev.identifier != peripheral.identifier {
                central.cancelPeripheralConnection(prev)
            }
            charMap.removeAll()
            activePeripheral = peripheral
            activeDeviceId = deviceId
            peripheral.delegate = self
            pendingConnectReqId = reqId
            central.connect(peripheral, options: nil)

        case "disconnect":
            if let p = activePeripheral {
                central.cancelPeripheralConnection(p)
            }
            activePeripheral = nil
            activeDeviceId = nil
            charMap.removeAll()
            replyOk(reqId)

        case "read":
            guard let p = activePeripheral,
                  let svc = msg["serviceUuid"] as? String,
                  let ch = msg["charUuid"] as? String,
                  let characteristic = charMap[charKey(svc, ch)] else {
                replyErr(reqId, "Characteristic not ready for read")
                return
            }
            let key = charKey(svc, ch)
            pendingReads[key, default: []].append(reqId)
            p.readValue(for: characteristic)

        case "write":
            guard let p = activePeripheral,
                  let svc = msg["serviceUuid"] as? String,
                  let ch = msg["charUuid"] as? String,
                  let b64 = msg["valueBase64"] as? String,
                  let bytes = Data(base64Encoded: b64),
                  let characteristic = charMap[charKey(svc, ch)] else {
                replyErr(reqId, "Characteristic not ready for write")
                return
            }
            let wantNoResp = (msg["withoutResponse"] as? Bool) ?? false
            let canNoResp = characteristic.properties.contains(.writeWithoutResponse)
            let canWithResp = characteristic.properties.contains(.write)
            let useNoResp = (wantNoResp && canNoResp) || (!canWithResp && canNoResp)

            if useNoResp {
                p.writeValue(bytes, for: characteristic, type: .withoutResponse)
                replyOk(reqId)
            } else {
                let key = charKey(svc, ch)
                pendingWrites[key, default: []].append(reqId)
                p.writeValue(bytes, for: characteristic, type: .withResponse)
            }

        case "subscribe":
            guard let p = activePeripheral,
                  let svc = msg["serviceUuid"] as? String,
                  let ch = msg["charUuid"] as? String,
                  let characteristic = charMap[charKey(svc, ch)] else {
                replyErr(reqId, "Characteristic not ready for notifications")
                return
            }
            if characteristic.isNotifying {
                replyOk(reqId)
                return
            }
            let key = charKey(svc, ch)
            pendingSubscribes[key, default: []].append(reqId)
            p.setNotifyValue(true, for: characteristic)

        default:
            replyErr(reqId, "Unknown command: \(cmd)")
        }
    }

    private func beginCoreBluetoothScan() {
        // 1. Immediately surface already-paired/connected Puffco devices (even if custom-named & not in blue pairing mode!)
        let alreadyConnected = central.retrieveConnectedPeripherals(withServices: PUFFCO_SERVICE_UUIDS)
        for p in alreadyConnected {
            let id = p.identifier.uuidString
            peripherals[id] = p
            emitEvent([
                "type": "device",
                "device": [
                    "deviceId": id,
                    "deviceName": p.name ?? "Paired Puffco",
                    "rssi": -50,
                    "serviceUUIDs": PUFFCO_SERVICE_UUIDS.map { $0.uuidString.lowercased() },
                    "isPuffcoAdv": true,
                    "alreadyConnected": true
                ]
            ])
        }

        // 2. Broad scan all nearby BLE peripherals (catches ANY custom-named Puffco!)
        central.scanForPeripherals(withServices: nil, options: [
            CBCentralManagerScanOptionAllowDuplicatesKey: false
        ])
    }

    // MARK: - CBCentralManagerDelegate

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        let st = stateString(central.state)
        emitEvent(["type": "state", "state": st])
        if central.state == .poweredOn && wantScan {
            beginCoreBluetoothScan()
        }
    }

    func centralManager(_ central: CBCentralManager,
                        didDiscover peripheral: CBPeripheral,
                        advertisementData: [String: Any],
                        rssi RSSI: NSNumber) {
        let id = peripheral.identifier.uuidString
        peripherals[id] = peripheral

        let advName = (advertisementData[CBAdvertisementDataLocalNameKey] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines)
        let devName = (advName?.isEmpty == false ? advName : peripheral.name) ?? ""

        let advServices = (advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID] ?? [])
            .map { $0.uuidString.lowercased() }

        var isPuffcoAdv = advServices.contains(where: { PUFFCO_SERVICE_SET.contains($0) })

        // Check Puffco BLE Manufacturer Company ID = 3075 (0x0C03 little-endian: 0x03, 0x0C)
        if !isPuffcoAdv, let mfg = advertisementData[CBAdvertisementDataManufacturerDataKey] as? Data, mfg.count >= 2 {
            let companyId = UInt16(mfg[0]) | (UInt16(mfg[1]) << 8)
            if companyId == 3075 {
                isPuffcoAdv = true
            }
        }

        emitEvent([
            "type": "device",
            "device": [
                "deviceId": id,
                "deviceName": devName,
                "rssi": RSSI.intValue,
                "serviceUUIDs": advServices,
                "isPuffcoAdv": isPuffcoAdv,
                "alreadyConnected": false
            ]
        ])
    }

    func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        peripheral.delegate = self
        pendingServiceDiscoverCount = 0
        peripheral.discoverServices(nil)
    }

    func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        if let reqId = pendingConnectReqId {
            pendingConnectReqId = nil
            replyErr(reqId, error?.localizedDescription ?? "Failed to connect to BLE peripheral")
        }
    }

    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        let id = peripheral.identifier.uuidString
        if let reqId = pendingConnectReqId {
            pendingConnectReqId = nil
            replyErr(reqId, error?.localizedDescription ?? "Disconnected during GATT discovery")
        }
        // Reject any in-flight operations
        for (_, ids) in pendingReads { ids.forEach { replyErr($0, "Device disconnected") } }
        for (_, ids) in pendingWrites { ids.forEach { replyErr($0, "Device disconnected") } }
        for (_, ids) in pendingSubscribes { ids.forEach { replyErr($0, "Device disconnected") } }
        pendingReads.removeAll()
        pendingWrites.removeAll()
        pendingSubscribes.removeAll()
        charMap.removeAll()
        if activeDeviceId == id {
            activePeripheral = nil
            activeDeviceId = nil
        }
        emitEvent([
            "type": "disconnected",
            "deviceId": id,
            "reason": error?.localizedDescription ?? "disconnected"
        ])
    }

    // MARK: - CBPeripheralDelegate

    func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        if let err = error {
            if let reqId = pendingConnectReqId {
                pendingConnectReqId = nil
                replyErr(reqId, "Service discovery failed: \(err.localizedDescription)")
            }
            return
        }
        let services = peripheral.services ?? []
        if services.isEmpty {
            finishConnectDiscovery(peripheral)
            return
        }
        pendingServiceDiscoverCount = services.count
        for svc in services {
            peripheral.discoverCharacteristics(nil, for: svc)
        }
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        let svcUuid = service.uuid.uuidString.lowercased()
        for ch in (service.characteristics ?? []) {
            charMap[charKey(svcUuid, ch.uuid.uuidString)] = ch
        }
        pendingServiceDiscoverCount -= 1
        if pendingServiceDiscoverCount <= 0 {
            finishConnectDiscovery(peripheral)
        }
    }

    private func finishConnectDiscovery(_ peripheral: CBPeripheral) {
        guard let reqId = pendingConnectReqId else { return }
        pendingConnectReqId = nil

        let servicesOut: [[String: Any]] = (peripheral.services ?? []).map { svc in
            let charsOut: [[String: Any]] = (svc.characteristics ?? []).map { ch in
                var props: [String] = []
                if ch.properties.contains(.read) { props.append("read") }
                if ch.properties.contains(.write) { props.append("write") }
                if ch.properties.contains(.writeWithoutResponse) { props.append("writeWithoutResponse") }
                if ch.properties.contains(.notify) { props.append("notify") }
                if ch.properties.contains(.indicate) { props.append("indicate") }
                return [
                    "uuid": ch.uuid.uuidString.lowercased(),
                    "properties": props
                ]
            }
            return [
                "uuid": svc.uuid.uuidString.lowercased(),
                "characteristics": charsOut
            ]
        }

        replyOk(reqId, data: [
            "deviceId": peripheral.identifier.uuidString,
            "name": peripheral.name ?? "",
            "services": servicesOut
        ])
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        let svcUuid = characteristic.service?.uuid.uuidString.lowercased() ?? ""
        let chUuid = characteristic.uuid.uuidString.lowercased()
        let key = charKey(svcUuid, chUuid)

        if var reqIds = pendingReads[key], !reqIds.isEmpty {
            let reqId = reqIds.removeFirst()
            pendingReads[key] = reqIds
            if let err = error {
                replyErr(reqId, err.localizedDescription)
            } else {
                let b64 = (characteristic.value ?? Data()).base64EncodedString()
                replyOk(reqId, data: b64)
            }
            return
        }

        if error == nil, let data = characteristic.value {
            emitEvent([
                "type": "notify",
                "deviceId": peripheral.identifier.uuidString,
                "serviceUuid": svcUuid,
                "charUuid": chUuid,
                "valueBase64": data.base64EncodedString()
            ])
        }
    }

    func peripheral(_ peripheral: CBPeripheral, didWriteValueFor characteristic: CBCharacteristic, error: Error?) {
        let svcUuid = characteristic.service?.uuid.uuidString.lowercased() ?? ""
        let chUuid = characteristic.uuid.uuidString.lowercased()
        let key = charKey(svcUuid, chUuid)

        if var reqIds = pendingWrites[key], !reqIds.isEmpty {
            let reqId = reqIds.removeFirst()
            pendingWrites[key] = reqIds
            if let err = error {
                replyErr(reqId, err.localizedDescription)
            } else {
                replyOk(reqId)
            }
        }
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateNotificationStateFor characteristic: CBCharacteristic, error: Error?) {
        let svcUuid = characteristic.service?.uuid.uuidString.lowercased() ?? ""
        let chUuid = characteristic.uuid.uuidString.lowercased()
        let key = charKey(svcUuid, chUuid)

        if var reqIds = pendingSubscribes[key], !reqIds.isEmpty {
            let reqId = reqIds.removeFirst()
            pendingSubscribes[key] = reqIds
            if let err = error {
                replyErr(reqId, err.localizedDescription)
            } else {
                replyOk(reqId)
            }
        }
    }
}

// Boot controller & stdin JSON-lines reader
let controller = BleController()

DispatchQueue.global(qos: .userInitiated).async {
    while let line = readLine(strippingNewline: true) {
        if line.isEmpty { continue }
        guard let data = line.data(using: .utf8),
              let json = try? JSONSerialization.jsonObject(with: data, options: []) as? [String: Any] else {
            continue
        }
        controller.handleCommand(json)
    }
    exit(0)
}

RunLoop.main.run()
