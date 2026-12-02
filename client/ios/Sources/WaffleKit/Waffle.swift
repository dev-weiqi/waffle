import Foundation

public enum Waffle {
    public static func start(
        appID: String,
        host: String = "127.0.0.1",
        port: Int = 9091,
        deviceName: String? = nil
    ) {
        WaffleRuntime.shared.start(
            appID: appID,
            host: ProcessInfo.processInfo.environment["WAFFLE_HOST"] ?? host,
            port: Int(ProcessInfo.processInfo.environment["WAFFLE_PORT"] ?? "") ?? port,
            deviceName: deviceName
        )
    }

    public static func configure(_ configuration: URLSessionConfiguration = .default) -> URLSessionConfiguration {
        var classes = configuration.protocolClasses ?? []
        if !classes.contains(where: WaffleURLProtocol.isWaffleProtocolClass),
           let protocolClass = WaffleURLProtocol.protocolClass(for: configuration) {
            classes.insert(protocolClass, at: 0)
        }
        configuration.protocolClasses = classes
        return configuration
    }

    public static func stop() {
        WaffleRuntime.shared.stop()
    }
}
