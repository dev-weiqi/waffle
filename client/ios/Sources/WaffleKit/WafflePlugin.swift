import Foundation

@_spi(Plugin)
public struct WafflePluginSocketRule: Sendable {
    public let ackPayload: String
    public let delayMs: Int
    public let pushEvent: String?
    public let pushPayload: String
}

@_spi(Plugin)
public enum WafflePlugin {
    public static func socketRule(transport: String, event: String, payload: String? = nil) -> WafflePluginSocketRule? {
        RuleStore.shared.socket(transport: transport, event: event, payload: payload).map {
            WafflePluginSocketRule(
                ackPayload: $0.ackPayload,
                delayMs: $0.delayMs,
                pushEvent: $0.pushEvent,
                pushPayload: $0.pushPayload
            )
        }
    }

    public static func expand(_ payload: String) -> String {
        expandMockPlaceholders(payload)
    }

    public static func registerPushHandler(
        connectionID: String,
        handler: @escaping (String, String) -> Void
    ) {
        WaffleRuntime.shared.registerPushHandler(connectionID, handler: handler)
    }

    public static func unregisterPushHandler(connectionID: String) {
        WaffleRuntime.shared.unregisterPushHandler(connectionID)
    }

    public static func reportSocketStatus(
        connectionID: String,
        transport: String,
        url: String,
        status: String
    ) {
        WaffleRuntime.shared.report(SocketStatusMessage(
            connectionId: connectionID,
            transport: transport,
            url: url,
            status: status,
            timestamp: nowMillis()
        ))
    }

    public static func reportSocketEvent(
        id: String = UUID().uuidString,
        connectionID: String,
        transport: String,
        direction: String,
        event: String,
        payload: String,
        mocked: Bool,
        label: String? = nil
    ) {
        WaffleRuntime.shared.report(SocketEventMessage(
            id: id,
            connectionId: connectionID,
            transport: transport,
            direction: direction,
            event: event,
            payload: payload,
            mocked: mocked,
            timestamp: nowMillis(),
            label: label
        ))
    }

    public static func reportSocketAck(id: String, payload: String?, mocked: Bool) {
        WaffleRuntime.shared.report(SocketAckMessage(
            id: id,
            payload: payload,
            mocked: mocked,
            timestamp: nowMillis()
        ))
    }
}
