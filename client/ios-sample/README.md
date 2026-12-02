English | [繁體中文](README.zh-TW.md)

# iOS sample

The sample uses the local Swift package to exercise traffic capture and mock responses for native HTTP, Socket.IO, and WebSocket.

From the repository root, start the built daemon:

```sh
npm --prefix server/daemon start
```

For a physical device, start the daemon with `WAFFLE_BIND=0.0.0.0` and set the scheme's `WAFFLE_HOST` variable to the Mac's LAN IP.

Open `client/ios-sample/WaffleIOSSample.xcodeproj`, select the simulator or connected device, and run the app.

Requests start when you select an action. Launching the app alone does not advance a mock sequence.

As in the Android samples, the action area scrolls independently in four columns. The Activity log stays at the bottom, and the interface follows the system appearance.

**Clear** affects only the sample log.

| Group | Actions |
| --- | --- |
| HTTP | GET, POST, errors, images, external API, and SSE through `URLSession.AsyncBytes` |
| Socket.IO | Connect, Send, ACK, Req/Res, Disconnect |
| Native WebSocket | Connect, Send, ACK, Disconnect |

To integrate your own app, follow the [native iOS guide](../ios/README.md) for the SDK and Xcode configuration.
