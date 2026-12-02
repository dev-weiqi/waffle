English | [繁體中文](README.zh-TW.md)

# Native iOS integration

The native iOS SDK captures an app’s HTTP and Socket traffic and supports mock responses.

To try it first, run the [iOS sample](../ios-sample/README.md).

Add the SDK with Swift Package Manager and select the product for your networking client:

| Product | Integration |
| --- | --- |
| `WaffleKit` | Apple `Foundation.URLSession` HTTP and `URLSessionWebSocketTask` |
| `WaffleSocketIO` | `Socket.IO Client Swift` traffic |

In Xcode, select **File > Add Package Dependencies**, enter `https://github.com/dev-weiqi/waffle.git`, and select the `ios` branch. Link `WaffleKit` for HTTP and `WaffleSocketIO` for Socket.IO.

For a local checkout, select **File > Add Local Package** and choose the repository root containing `Package.swift`.

The Git tag `ios/1.0.0` pins the native SDK source for Waffle 1.0.0. Use its commit SHA in Xcode to pin that revision.

## Build configurations

Link the Swift package products in the configurations where the app uses Waffle. The package has no noop variant. A compilation condition around imports and calls does not remove a linked product. Xcode’s **Do Not Embed** setting also leaves linkage intact.

The examples use Debug to demonstrate configuration-specific integration. To exclude Waffle from AdHoc and Release, enable the chosen flag (`DEBUG` or `DEVELOPMENT`) only in Debug and keep Waffle types out of shared interfaces. Use the original networking implementation in excluded configurations.

For the linker configuration and archive checks, see [Security](#security).

## Start the SDK

Call `Waffle.start` once before creating HTTP or socket clients:

```swift
#if DEBUG
import WaffleKit
#endif

#if DEBUG
Waffle.start(appID: Bundle.main.bundleIdentifier ?? "com.example.app")
#endif
```

The simulator connects to `127.0.0.1:9091` by default.

On a physical device, start the daemon with `WAFFLE_BIND=0.0.0.0` and set `WAFFLE_HOST` in the Xcode scheme to the Mac's LAN IP. `WAFFLE_PORT` overrides port `9091`.

## HTTP with URLSession

HTTP uses Apple Foundation without a third-party networking dependency. Pass the app's `URLSessionConfiguration` through `Waffle.configure` before creating the session:

```swift
import Foundation
#if DEBUG
import WaffleKit
#endif

let configuration = URLSessionConfiguration.default
#if DEBUG
Waffle.configure(configuration)
#endif
let session = URLSession(configuration: configuration)
```

Use this session in the existing network layer, retaining its request construction, decoding, and authentication. The session supports traffic inspection, HTTP response mocks, delay-only rules, placeholders, and response breakpoints.

## Socket.IO

The package integrates `Socket.IO Client Swift`. Wrap the existing `SocketIOClient`, then use the wrapper for listeners and emits:

```swift
import SocketIO
import WaffleSocketIO

let manager = SocketManager(socketURL: socketURL, config: socketConfig)
let rawSocket = manager.socket(forNamespace: namespace)
let socket = WaffleSocketIO.wrap(rawSocket, url: socketURL.absoluteString)

socket.on("chat:new") { values, ack in
    // Existing handler
}

socket.connect()
socket.emitWithAck("chat:send", "hello").timingOut(after: 5) { values in
    // Existing ack handler
}
```

Keep the `SocketManager` alive for as long as the socket is used. Socket.IO inspection, ack mocks, event-reply mocks, labels, and daemon push events run through `WaffleSocket`.

For new code, the SDK can create and retain the manager:

```swift
let socket = WaffleSocketIO.socket(url: socketURL, config: socketConfig)
socket.connect()
```

## Native WebSocket

For code based on `URLSessionWebSocketTask`, create `WaffleWebSocket` instead:

```swift
import WaffleKit

let socket = WaffleWebSocket(url: webSocketURL)
socket.resume()

Task {
    try await socket.send(.string("hello"))
    let message = try await socket.receive()
    print(message)
}
```

Call `socket.cancel()` when the owner closes the connection.

Native WebSocket inspection, reply mocks, and daemon push events use the current daemon protocol.

## Failure behavior

Waffle preserves the app's original networking behavior for unsupported traffic and SDK failures. Malformed rule messages and daemon disconnects clear the affected active rules. Explicitly matched mocks, delays, and armed breakpoints change traffic as configured.

## Verification workflows

The SDK reports rule hits and acknowledges rule synchronization. It advertises support through `mock-observability`, `http-sequences`, and `http-sse-mocks`.

**HTTP response sequences**

HTTP sequences reserve a step atomically per matching request. Repeat-last, loop,
and stop behavior match the Kotlin SDK. Stop fails locally without sending the
request to the backend.

Identical rule resends and temporary daemon disconnects
preserve the position; changing the sequence/reset token, deleting the rule, or
restarting the app resets it. Background requests can also consume steps.

**Timed SSE streams**

Timed SSE mocks emit UTF-8 frames through URLProtocol, with per-event delay, optional
event/id/retry fields and placeholder expansion for data.

They support normal close,
open until the caller cancels or times out, and disconnect errors.

The SDK removes the `Content-Length` and `Transfer-Encoding` response headers. Each request starts a separate stream. Canceling the request stops delivery of subsequent events.

Captured streaming mocks omit the response body.
A rule hit confirms selection, not completion or UI correctness.

For parameterized scenarios, verification runs, `wait_for_hits`, and `export_run_summary`, see [MCP workflows](../../server/daemon/MCP.md).

## Security

Use the configuration and archive checks below to keep Waffle out of production builds.

For data masking and daemon access limits, see [MCP security](../../server/daemon/MCP.md#security).

### Xcode configuration

This setup was tested with `WaffleKit.o`. The package builds in every configuration, but only Debug links it into the app.

1. Remove `WaffleKit` from the app target's Build Phases > Link Binary With Libraries.
2. Add a `PBXTargetDependency` in the project file with `productRef` pointing to the WaffleKit package product, and include it in the app target's `dependencies`. Confirm WaffleKit appears in Target Dependencies. Removing only the Frameworks entry or changing `packageProductDependencies` can still allow automatic linking.
3. Add `"$(BUILT_PRODUCTS_DIR)/WaffleKit.o"` to Other Linker Flags for Debug only, preserving existing flags and `$(inherited)`. AdHoc and Release must not inherit this path.

Do not add WaffleKit back through General > Frameworks: AdHoc and Release will link it again without a build error.

Clean after applying this setup and after SDK updates, since object file changes may not trigger relinking.

### Verification

Verify API and socket traffic in Debug, then archive AdHoc and Release separately. Run this command on the app executable and confirm that `nm` reports no errors and the count is `0`:

```bash
nm -U /path/to/App.app/App | grep -c '10WaffleKit'
```

If symbols have been stripped, also check the linker inputs or Link Map. This test covered WaffleKit only; verify `WaffleSocketIO` and its dependencies separately.
