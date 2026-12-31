import Foundation
import CoreBluetooth
import WebKit
import UIKit

// Native iOS CoreBluetooth <-> WKWebView Bridge
// Exposes window.lunarNativeBle matching LunarPeak's unified CoreBluetooth contract.

private let PUFFCO_SERVICE_UUIDS: [CBUUID] = [
    CBUUID(string: "e276967f-ea8a-478a-a92e-d78f5dd15dd5"), // LORAX
    CBUUID(string: "06caf9c0-74d3-454f-9be9-e30cd999c17a"), // Legacy Peak Pro
    CBUUID(string: "420b9b40-457d-4abe-a3bf-71609d79581b"), // PUP
    CBUUID(string: "1d14d6ee-fd63-4fa1-bfa4-8f47b42119f0"), // OTA
]
private let PUFFCO_SERVICE_SET: Set<String> = Set(PUFFCO_SERVICE_UUIDS.map { $0.uuidString.lowercased() })

final class CoreBluetoothBridge: NSObject, WKScriptMessageHandler, CBCentralManagerDelegate, CBPeripheralDelegate {
    weak var webView: WKWebView?
    var onOpenAuthUrl: ((URL) -> Void)?
    var onCloseAuthSheet: (() -> Void)?

    private let bleQueue = DispatchQueue(label: "com.iitzlunarttv.lunarpeak.iosble")
    private var central: CBCentralManager?

    private var peripherals: [String: CBPeripheral] = [:]
    private var activePeripheral: CBPeripheral?
    private var activeDeviceId: String?
    private var charMap: [String: CBCharacteristic] = [:]

    private var wantScan = false
    private var pendingConnectReqId: String?
    private var pendingServiceDiscoverCount = 0
    private var pendingReads: [String: [String]] = [:]
    private var pendingWrites: [String: [String]] = [:]
    private var pendingSubscribes: [String: [String]] = [:]

    static let bootstrapJS: String = """
    (function() {
      if (window.lunarNativeBle) return;
      let seq = 1;
      const pending = new Map();
      const listeners = new Set();

      window.__lunarBleReply = function(msg) {
        if (!msg || !msg.reqId) return;
        const entry = pending.get(msg.reqId);
        if (!entry) return;
        clearTimeout(entry.timer);
        pending.delete(msg.reqId);
        if (msg.ok) entry.resolve(msg.data);
        else entry.reject(new Error(msg.error || 'CoreBluetooth error'));
      };

      window.__lunarBleEvent = function(ev) {
        for (const fn of listeners) {
          try { fn(ev); } catch (e) {}
        }
      };

      function callNative(cmd, args) {
        return new Promise((resolve, reject) => {
          const reqId = 'ios_' + (seq++);
          const timeoutMs = cmd === 'connect' ? 20000 : 12000;
          const timer = setTimeout(() => {
            if (pending.has(reqId)) {
              pending.delete(reqId);
              reject(new Error('iOS Bluetooth timeout (' + cmd + ')'));
            }
          }, timeoutMs);
          pending.set(reqId, { resolve, reject, timer });
          try {
            window.webkit.messageHandlers.lunarBle.postMessage(Object.assign({ reqId, cmd }, args || {}));
          } catch (err) {
            clearTimeout(timer);
            pending.delete(reqId);
            reject(err);
          }
        });
      }

      window.lunarNativeBle = {
        platform: 'ios',
        getBluetoothState: () => callNative('getState'),
        startScan: () => callNative('startScan'),
        stopScan: () => callNative('stopScan'),
        connect: (deviceId) => callNative('connect', { deviceId }),
        disconnect: (deviceId) => callNative('disconnect', { deviceId }),
        read: (deviceId, serviceUuid, charUuid) => callNative('read', { deviceId, serviceUuid, charUuid }),
        write: (deviceId, serviceUuid, charUuid, valueBase64, withoutResponse) =>
          callNative('write', { deviceId, serviceUuid, charUuid, valueBase64, withoutResponse: Boolean(withoutResponse) }),
        subscribe: (deviceId, serviceUuid, charUuid) => callNative('subscribe', { deviceId, serviceUuid, charUuid }),
        openBluetoothSettings: () => {
          try { window.webkit.messageHandlers.lunarBle.postMessage({ cmd: 'openSettings' }); } catch (e) {}
        },
        openAuthUrl: (url) => {
          try { window.webkit.messageHandlers.lunarBle.postMessage({ cmd: 'openAuthUrl', url: String(url || '') }); } catch (e) {}
        },
        closeAuthSheet: () => {
          try { window.webkit.messageHandlers.lunarBle.postMessage({ cmd: 'closeAuthSheet' }); } catch (e) {}
        },
        onEvent: (handler) => {
          listeners.add(handler);
          return () => listeners.delete(handler);
        },
      };
    })();
    """

    private func ensureCentral() -> CBCentralManager {
        if let existing = central { return existing }
        let mgr = CBCentralManager(delegate: self, queue: bleQueue, options: [
            CBCentralManagerOptionShowPowerAlertKey: true
        ])
        central = mgr
        return mgr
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

    private func postToJS(_ fnName: String, payload: [String: Any]) {
        guard JSONSerialization.isValidJSONObject(payload),
              let data = try? JSONSerialization.data(withJSONObject: payload, options: []),
              let jsonStr = String(data: data, encoding: .utf8) else { return }
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript("window.\(fnName)(\(jsonStr));", completionHandler: nil)
        }
    }

    private func replyOk(_ reqId: String, data: Any = [:]) {
        postToJS("__lunarBleReply", payload: ["reqId": reqId, "ok": true, "data": data])
    }

    private func replyErr(_ reqId: String, _ message: String) {
        postToJS("__lunarBleReply", payload: ["reqId": reqId, "ok": false, "error": message])
    }

    private func emitEvent(_ payload: [String: Any]) {
        postToJS("__lunarBleEvent", payload: payload)
    }

    // MARK: - WKScriptMessageHandler

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any] else { return }
        let cmd = body["cmd"] as? String ?? ""
        if cmd == "openSettings" {
            DispatchQueue.main.async {
                if let url = URL(string: UIApplication.openSettingsURLString) {
                    UIApplication.shared.open(url)
                }
            }
            return
        }
        if cmd == "openAuthUrl" {
            let raw = body["url"] as? String ?? ""
            if let url = URL(string: raw),
               let scheme = url.scheme?.lowercased(),
               (scheme == "https" || scheme == "http") {
                DispatchQueue.main.async { [weak self] in
                    self?.onOpenAuthUrl?(url)
                }
            }
            return
        }
        if cmd == "closeAuthSheet" {
            DispatchQueue.main.async { [weak self] in
                self?.onCloseAuthSheet?()
            }
            return
        }
        bleQueue.async { [weak self] in
            self?.handleCommand(body)
        }
    }

    private func handleCommand(_ msg: [String: Any]) {
        let reqId = msg["reqId"] as? String ?? ""
        let cmd = msg["cmd"] as? String ?? ""
        let mgr = ensureCentral()

        switch cmd {
        case "getState":
            replyOk(reqId, data: ["state": stateString(mgr.state)])

        case "startScan":
            wantScan = true
            let st = stateString(mgr.state)
            if mgr.state == .poweredOn {
                beginScan(mgr)
            }
            replyOk(reqId, data: ["state": st])

        case "stopScan":
            wantScan = false
            if mgr.state == .poweredOn {
                mgr.stopScan()
            }
            replyOk(reqId)

        case "connect":
            guard let deviceId = msg["deviceId"] as? String else {
                replyErr(reqId, "Missing deviceId")
                return
            }
            guard mgr.state == .poweredOn else {
                replyErr(reqId, "Bluetooth is \(stateString(mgr.state)). Enable Bluetooth in iOS Settings.")
                return
            }
            var target = peripherals[deviceId]
            if target == nil, let uuid = UUID(uuidString: deviceId) {
                let retrieved = mgr.retrievePeripherals(withIdentifiers: [uuid])
                if let p = retrieved.first {
                    peripherals[deviceId] = p
                    target = p
                }
            }
            guard let peripheral = target else {
                replyErr(reqId, "Device not found. Scan again and tap your Puffco.")
                return
            }
            wantScan = false
            mgr.stopScan()

            if let prev = activePeripheral, prev.identifier != peripheral.identifier {
                mgr.cancelPeripheralConnection(prev)
            }
            charMap.removeAll()
            activePeripheral = peripheral
            activeDeviceId = deviceId
            peripheral.delegate = self
            pendingConnectReqId = reqId
            mgr.connect(peripheral, options: nil)

        case "disconnect":
            if let p = activePeripheral {
                mgr.cancelPeripheralConnection(p)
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

    private func beginScan(_ mgr: CBCentralManager) {
        // 1. Immediately surface already-paired Puffco devices (works even when custom-named!)
        let connected = mgr.retrieveConnectedPeripherals(withServices: PUFFCO_SERVICE_UUIDS)
        for p in connected {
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

        // 2. Scan all nearby BLE peripherals so any custom-named Puffco appears immediately
        mgr.scanForPeripherals(withServices: nil, options: [
            CBCentralManagerScanOptionAllowDuplicatesKey: false
        ])
    }

    // MARK: - CBCentralManagerDelegate

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        let st = stateString(central.state)
        emitEvent(["type": "state", "state": st])
        if central.state == .poweredOn && wantScan {
            beginScan(central)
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
