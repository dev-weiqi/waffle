English | [繁體中文](README.zh-TW.md)

<h1 align="center">Waffle 🧇</h1>

<p align="center">
  <a href="https://github.com/dev-weiqi/waffle/tags"><img src="https://img.shields.io/github/v/tag/dev-weiqi/waffle?label=version" alt="Latest version"></a>
  <a href="https://www.npmjs.com/package/@dev-weiqi/waffle"><img src="https://img.shields.io/npm/v/%40dev-weiqi%2Fwaffle?label=npm" alt="npm"></a>
  <a href="https://central.sonatype.com/namespace/io.github.dev-weiqi.waffle"><img src="https://img.shields.io/maven-central/v/io.github.dev-weiqi.waffle/core?label=maven" alt="Maven Central"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green" alt="License"></a>
</p>

Waffle captures HTTP and Socket traffic from your app and lets you mock responses from a local UI or MCP client.

![All tab showing HTTP requests and Socket events](docs/assets/waffle-all-preview.png)

## Why Waffle

We used [Flipper](https://github.com/facebook/flipper) to inspect network traffic. Our Flipper integration ran into compatibility issues when we migrated to [16 KB memory pages on Android](https://developer.android.com/guide/practices/page-sizes). With Flipper archived and no longer maintained, we built Waffle to replace it and give developers a better overall user experience.

* **Simple setup for native Android and Kotlin Multiplatform (KMP).** Start Waffle when your app launches and connect it to your existing OkHttp or Ktor client. You can inspect HTTPS traffic without configuring a proxy or installing a certificate on the device. If Android and iOS share a Ktor client, install the Waffle plugin once in shared code. The native iOS SDK is experimental. See the [ios branch](https://github.com/dev-weiqi/waffle/tree/ios).
* **Verify changes with a coding agent.** After a change to retry logic, for example, an agent can use MCP to make the first request return 503 and the next return 200. Once you exercise the flow in the app, the agent can check the captured traffic to see whether the app actually retried.

Developers at our company use Waffle across five projects to inspect traffic and verify app behavior in their day-to-day work.

## Use the UI

Start the daemon and your SDK-enabled app, then select the device at `http://localhost:9091`.

* **API** shows live requests and responses, headers, JSON, images, and animated WebP. Look for the mock badge or copy a request as cURL.
* **Socket** shows Socket.IO and WebSocket connections, events, payloads, acknowledgments, and server pushes.
* **Mocks** lets you configure HTTP responses, delay-only rules, Socket.IO acknowledgments, WebSocket replies, and push events for the selected device.

Select **Mock this path** on an HTTP request or **Mock this ack** on an outgoing Socket event. The device SDK applies the rule locally.

See the [mock editor guide](docs/GUIDE.md#mock-editors) to match specific requests or customize replies.

## AI tools through MCP

`waffle mcp` lets an AI client inspect HTTP and Socket traffic, edit mocks, inject events, and control response breakpoints. It connects to a running daemon. MCP itself requires no additional app SDK integration.

See [example prompts and setup](server/daemon/MCP.md) for client configuration, tools, and data masking.

## Install Waffle

### Desktop app (macOS)

Download the disk image from [Releases](https://github.com/dev-weiqi/waffle/releases). Choose `Waffle-server-mac-aarch64.dmg` for Apple Silicon or `Waffle-server-mac-x64.dmg` for Intel. Open it and drag `Waffle.app` into `/Applications`. Install [Node.js](https://nodejs.org) 20 or later to update the daemon from within the app.

You can also install Waffle and Node.js with Homebrew:

```bash
brew install --cask dev-weiqi/tap/waffle
```

Open Waffle from Applications to view traffic. You can change the daemon port in the app’s settings.

⚠️ The macOS release workflow does not configure Developer ID code signing. If macOS reports “Waffle is damaged,” confirm that the disk image came from this project’s GitHub Releases before running the following command to clear the quarantine flag:

```bash
xattr -d com.apple.quarantine /Applications/Waffle.app
```

### Browser UI (npm)

The daemon runs on your dev machine. It serves the browser UI, stores mock rules and
keeps `adb reverse` alive for Android devices.

Requires [Node.js](https://nodejs.org) 20+, plus `adb` on your PATH for Android.

```bash
npm install -g @dev-weiqi/waffle
waffle start
```

The UI opens at [http://localhost:9091](http://localhost:9091). Without installing:

```bash
npx @dev-weiqi/waffle start
```

If port 9091 is taken, Waffle offers to free it, or pick another port:

```bash
PORT=9092 waffle start
```

The daemon binds to `127.0.0.1` by default. Android (`adb reverse`), the iOS simulator
and a USB-connected iPhone reach it over `localhost`.

Only a device on Wi-Fi needs it
opened up, together with `host` in the app (see [Start Waffle](#start-waffle)):

```bash
WAFFLE_BIND=0.0.0.0 waffle start
```

Update, or pin a version:

```bash
npm install -g @dev-weiqi/waffle@latest
npm install -g @dev-weiqi/waffle@1.2.0
```

## Add the SDK

The Kotlin Multiplatform SDK supports OkHttp, Ktor Client, Socket.IO, and Ktor WebSocket.

Add `core` plus the modules for the clients you use. For configurations that do not need Waffle, use the corresponding `-noop` modules. They expose the same API with an empty implementation.

| Client | Waffle artifact |
| --- | --- |
| OkHttp | `io.github.dev-weiqi.waffle:okhttp` |
| Ktor Client | `io.github.dev-weiqi.waffle:ktor` |
| Socket.IO | `io.github.dev-weiqi.waffle:socketio` |
| Ktor WebSocket | `io.github.dev-weiqi.waffle:ktor-ws` |
| Native iOS HTTP and WebSocket | Swift package product `WaffleKit` |
| Native iOS Socket.IO | Swift package product `WaffleSocketIO` |

The native iOS SDK supports URLSession, Socket.IO, and `URLSessionWebSocketTask`. The Swift package has no noop variant.

For Xcode linking options and archive checks, see the [native iOS integration guide](client/ios/README.md#build-configurations).

```kotlin
val waffleVersion = "1.2.0"

dependencies {
    debugImplementation("io.github.dev-weiqi.waffle:core:$waffleVersion")
    releaseImplementation("io.github.dev-weiqi.waffle:core-noop:$waffleVersion")

    debugImplementation("io.github.dev-weiqi.waffle:okhttp:$waffleVersion")
    releaseImplementation("io.github.dev-weiqi.waffle:okhttp-noop:$waffleVersion")

    debugImplementation("io.github.dev-weiqi.waffle:ktor:$waffleVersion")
    releaseImplementation("io.github.dev-weiqi.waffle:ktor-noop:$waffleVersion")

    debugImplementation("io.github.dev-weiqi.waffle:socketio:$waffleVersion")
    releaseImplementation("io.github.dev-weiqi.waffle:socketio-noop:$waffleVersion")

    debugImplementation("io.github.dev-weiqi.waffle:ktor-ws:$waffleVersion")
    releaseImplementation("io.github.dev-weiqi.waffle:ktor-ws-noop:$waffleVersion")
}
```

For KMP shared code, add the modules to `commonMain`:

```kotlin
commonMain.dependencies {
    implementation("io.github.dev-weiqi.waffle:core:$waffleVersion")
    implementation("io.github.dev-weiqi.waffle:ktor:$waffleVersion")
    implementation("io.github.dev-weiqi.waffle:ktor-ws:$waffleVersion")
}
```

### Connection to the daemon

The SDK owns its plain WebSocket connection to `localhost:9091`, using the same
socket and WebSocket primitives as its USB transport. Apps do not need to add a
Ktor client engine for Waffle, and Waffle does not register an engine that could
change the app's own `HttpClient()` selection.

Android apps need the usual
`android.permission.INTERNET` permission.

## Start Waffle

Start the SDK once at app launch. It retries daemon connections in the background without passing connection errors to the app.

```kotlin
import dev.weiqi.waffle.core.Waffle

class App : Application() {
    override fun onCreate() {
        super.onCreate()
        Waffle.start(appId = packageName)
    }
}
```

The default `Waffle.start(appId)` works everywhere except Wi-Fi:

| App runs on | Link | Setup |
|-------------|------|-------|
| Android device / emulator | `adb reverse` to `localhost:9091` | none (adb on PATH) |
| iOS simulator | `localhost:9091` (shares the Mac's loopback) | none |
| iPhone over USB | daemon dials the app through usbmuxd | none |
| Any device over Wi-Fi | app to your Mac's LAN IP | `WAFFLE_BIND=0.0.0.0` + `host` |

**iPhone over USB.** The SDK listens on the device's `127.0.0.1:9092` and the daemon
connects in through usbmuxd (built into macOS). The phone must be paired with this Mac
and the app in the foreground; it shows up within about 5 s. Set `WAFFLE_USB_PORT` on
both sides if 9092 is taken.

Only Waffle traffic uses the USB link, so `localhost` in
the app's own requests still means the phone.

Over Wi-Fi, pass your Mac's LAN address:

```kotlin
Waffle.start(appId = "com.example.app", host = "192.168.1.20")
```

Or override at runtime without rebuilding:

```bash
adb shell setprop debug.waffle.port 9092
adb shell setprop debug.waffle.host 192.168.1.20
```

## Attach your clients

OkHttp:

```kotlin
import dev.weiqi.waffle.okhttp.WaffleOkHttp

val okHttp = OkHttpClient.Builder()
    .addInterceptor(WaffleOkHttp.interceptor())
    .build()
```

Ktor client:

```kotlin
import dev.weiqi.waffle.ktor.WaffleKtor

val ktor = HttpClient(CIO) {
    install(Auth) { /* ... */ }
    install(WaffleKtor) // install last, see below
}
```

> **Install `WaffleKtor` after every plugin that reacts to responses** (`Auth`, retry).
> A matched mock short-circuits the send chain, so plugins installed after Waffle never
> see it. Installed last, a mocked 401 still triggers `Auth`'s token refresh.

Socket.IO:

```kotlin
import dev.weiqi.waffle.socketio.WaffleSocketIO

val raw = IO.socket("https://api.example.com")
val socket = WaffleSocketIO.wrap(raw, "https://api.example.com")

socket.connect()
socket.emit("cart:update", mapOf("sku" to "pro"))
```

If your app multiplexes everything over one event, pass a `label` to `on`. It returns a
short tag shown as `event(tag)` in the UI; the real event name is still used for
listeners, the wire and mock matching. Return null for no tag:

```kotlin
socket.on("message", label = { args ->
    args.optJSONObject(0)?.optString("type")?.takeIf { it.isNotEmpty() }
}) { args ->
    // normal listener
}
// server sends: message {"type":"chat",...} → listed as message(chat)
```

Ktor WebSocket: install the plugin once and plain `webSocket` calls are monitored:

```kotlin
import dev.weiqi.waffle.ktorws.WaffleKtorWs

val ktor = HttpClient(CIO) {
    install(WaffleKtorWs)
    install(WebSockets)
}

val session = ktor.webSocketSession("wss://api.example.com/realtime")
session.send("ping")
```

## Modules

| Artifact | Use it for |
| --- | --- |
| `io.github.dev-weiqi.waffle:core` | SDK connection, device identity, mock rule sync |
| `io.github.dev-weiqi.waffle:okhttp` | OkHttp inspection and HTTP mocks |
| `io.github.dev-weiqi.waffle:ktor` | Ktor client inspection for Android, iOS and JVM |
| `io.github.dev-weiqi.waffle:socketio` | Socket.IO inspection, ack mocks, push events |
| `io.github.dev-weiqi.waffle:ktor-ws` | Ktor WebSocket inspection and reply mocks |

Each artifact has a `-noop` twin with the same API.

## Local development

Run a sample app to test traffic capture and mock responses. The Android sample (`sample`) demonstrates OkHttp and Ktor. The Compose Multiplatform sample (`sample-cmp`) uses Ktor on Android and iOS.

```bash
npm run setup
npm start

cd client
./gradlew :sample:installDebug
./gradlew :sample-cmp:installDebug
```

Run client and server unit tests from the repository root:

```bash
npm test
```

Build checks from the repository root:

```bash
npm --prefix server/daemon run typecheck
npm --prefix server/ui run build
(cd client && ./gradlew :sample:compileDebugKotlin :sample-cmp:compileDebugKotlinAndroid)
```

See the [user guide](docs/GUIDE.md) for daily use and the [protocol](PROTOCOL.md) for message formats.

## Security

For data masking, its limitations, and daemon access precautions, see [Security in the MCP guide](server/daemon/MCP.md#security).
