// The native side of the MIDI bridge (src/platform/midiBridge.ts): CoreMIDI's sources and destinations as ports,
// incoming MIDI passed to the page stamped on the host clock, the page's sends played out (scheduled ones by
// CoreMIDI, on time). Messages travel as JSON strings both ways: post({ json }) in, a "message" event { json } out.
import Capacitor
import CoreMIDI
import Foundation

@objc(MidiBridgePlugin)
public class MidiBridgePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MidiBridgePlugin"
    public let jsName = "MidiBridge"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "post", returnType: CAPPluginReturnNone)
    ]

    private var client = MIDIClientRef()
    private var inPort = MIDIPortRef()
    private var outPort = MIDIPortRef()
    private var started = false
    private let clock: MidiCodec.Clock = {
        var tb = mach_timebase_info_data_t()
        mach_timebase_info(&tb)
        return MidiCodec.Clock(numer: UInt64(tb.numer), denom: UInt64(tb.denom))
    }()
    /// Connected sources: refCon number → port id. Read on CoreMIDI's thread, so behind a lock.
    private var sourceIds: [Int: String] = [:]
    private var connected: [MIDIEndpointRef] = []
    private let lock = NSLock()

    private func hostNowMs() -> Double { clock.ms(ticks: mach_absolute_time()) }

    @objc func post(_ call: CAPPluginCall) {
        guard let json = call.getString("json"),
              let data = json.data(using: .utf8),
              let msg = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              let t = msg["t"] as? String else { return }
        switch t {
        case "hello":
            DispatchQueue.main.async { self.start(); self.rescan() }
        case "ping":
            emit(["t": "pong", "id": msg["id"] ?? 0, "host": hostNowMs()])
        case "send":
            guard let port = msg["port"] as? String, let raw = msg["data"] as? [NSNumber],
                  let dest = endpoint(id: port) else { return }
            let host = (msg["host"] as? NSNumber)?.doubleValue
            send(raw.map { UInt8(truncatingIfNeeded: $0.intValue) }, to: dest, atHostMs: host)
        case "clear":
            if let port = msg["port"] as? String, let dest = endpoint(id: port) { MIDIFlushOutput(dest) }
        default:
            break
        }
    }

    // MARK: - CoreMIDI

    private func start() {
        if started { return }
        started = true
        // Network MIDI: the iPad shows up in the Mac's Audio MIDI Setup, so a Mac's keyboard can play into it
        MIDINetworkSession.default().isEnabled = true
        MIDINetworkSession.default().connectionPolicy = .anyone
        // a Mac connecting or leaving doesn't change the MIDI setup, so the session's own notice rescans too
        NotificationCenter.default.addObserver(forName: NSNotification.Name(MIDINetworkNotificationSessionDidChange), object: nil, queue: .main) { [weak self] _ in
            self?.rescan()
        }
        MIDIClientCreateWithBlock("Toolshed" as CFString, &client) { [weak self] notification in
            if notification.pointee.messageID == .msgSetupChanged {
                DispatchQueue.main.async { self?.rescan() }
            }
        }
        MIDIInputPortCreateWithProtocol(client, "Toolshed in" as CFString, ._1_0, &inPort) { [weak self] list, refCon in
            self?.received(list, refCon: refCon)
        }
        MIDIOutputPortCreate(client, "Toolshed out" as CFString, &outPort)
    }

    private static func id(of endpoint: MIDIEndpointRef) -> String {
        var uid: Int32 = 0
        MIDIObjectGetIntegerProperty(endpoint, kMIDIPropertyUniqueID, &uid)
        return String(uid)
    }

    private static func name(of endpoint: MIDIEndpointRef) -> String {
        var name: Unmanaged<CFString>?
        if MIDIObjectGetStringProperty(endpoint, kMIDIPropertyDisplayName, &name) == noErr, let n = name?.takeRetainedValue() {
            return n as String
        }
        return "MIDI device"
    }

    private func endpoint(id: String) -> MIDIEndpointRef? {
        guard let uid = Int32(id) else { return nil }
        var obj = MIDIObjectRef()
        var type = MIDIObjectType.other
        guard MIDIObjectFindByUniqueID(uid, &obj, &type) == noErr, type == .destination || type == .externalDestination else { return nil }
        return obj
    }

    /// The network session's port is always there; it's listed only while a Mac is connected to it, by its name.
    private static func networkName() -> String? {
        let session = MIDINetworkSession.default()
        let names = session.connections().map { $0.host.name }.filter { !$0.isEmpty }
        if names.isEmpty { return nil }
        return "Network MIDI (" + names.joined(separator: ", ") + ")"
    }

    private static func isNetwork(_ endpoint: MIDIEndpointRef) -> Bool {
        let session = MIDINetworkSession.default()
        return endpoint == session.sourceEndpoint() || endpoint == session.destinationEndpoint()
    }

    /// Reconnects every source and tells the page which ports there are.
    private func rescan() {
        let network = Self.networkName()
        for src in connected { MIDIPortDisconnectSource(inPort, src) }
        connected = []
        var ids: [Int: String] = [:]
        var inputs: [[String: String]] = []
        for i in 0..<MIDIGetNumberOfSources() {
            let src = MIDIGetSource(i)
            if Self.isNetwork(src) && network == nil { continue }
            let id = Self.id(of: src)
            let ref = ids.count + 1
            ids[ref] = id
            MIDIPortConnectSource(inPort, src, UnsafeMutableRawPointer(bitPattern: ref))
            connected.append(src)
            inputs.append(["id": id, "name": Self.isNetwork(src) ? network! : Self.name(of: src)])
        }
        lock.lock(); sourceIds = ids; lock.unlock()
        var outputs: [[String: String]] = []
        for i in 0..<MIDIGetNumberOfDestinations() {
            let dest = MIDIGetDestination(i)
            if Self.isNetwork(dest) && network == nil { continue }
            outputs.append(["id": Self.id(of: dest), "name": Self.isNetwork(dest) ? network! : Self.name(of: dest)])
        }
        emit(["t": "ports", "inputs": inputs, "outputs": outputs])
    }

    /// On CoreMIDI's thread: each packet's words as MIDI 1.0 bytes, stamped with its host time (0 = now).
    private func received(_ list: UnsafePointer<MIDIEventList>, refCon: UnsafeMutableRawPointer?) {
        let ref = Int(bitPattern: refCon)
        lock.lock(); let port = sourceIds[ref]; lock.unlock()
        guard let port else { return }
        for packet in list.unsafeSequence() {
            let count = Int(packet.pointee.wordCount)
            let words = withUnsafeBytes(of: packet.pointee.words) { raw in
                Array(raw.bindMemory(to: UInt32.self).prefix(count))
            }
            let bytes = MidiCodec.bytes(fromWords: words)
            if bytes.isEmpty { continue }
            let ts = packet.pointee.timeStamp
            emit(["t": "midi", "port": port, "data": bytes.map { Int($0) }, "host": ts == 0 ? hostNowMs() : clock.ms(ticks: ts)])
        }
    }

    private func send(_ bytes: [UInt8], to dest: MIDIEndpointRef, atHostMs host: Double?) {
        let words = MidiCodec.words(fromBytes: bytes)
        if words.isEmpty { return }
        let ticks = host.map { clock.ticks(ms: $0) } ?? 0
        let size = 1024
        let buffer = UnsafeMutableRawPointer.allocate(byteCount: size, alignment: MemoryLayout<MIDIEventList>.alignment)
        defer { buffer.deallocate() }
        let list = buffer.bindMemory(to: MIDIEventList.self, capacity: 1)
        var packet = MIDIEventListInit(list, ._1_0)
        for w in words {
            var word = w
            packet = MIDIEventListAdd(list, size, packet, MIDITimeStamp(ticks), 1, &word)
        }
        MIDISendEventList(outPort, dest, list)
    }

    private func emit(_ msg: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: msg), let json = String(data: data, encoding: .utf8) else { return }
        notifyListeners("message", data: ["json": json])
    }
}
