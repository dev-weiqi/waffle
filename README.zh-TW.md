[English](README.md) | 繁體中文

<h1 align="center">Waffle 🧇</h1>

<p align="center">
  <a href="https://github.com/dev-weiqi/waffle/tags"><img src="https://img.shields.io/github/v/tag/dev-weiqi/waffle?label=version" alt="最新版本"></a>
  <a href="https://www.npmjs.com/package/@dev-weiqi/waffle"><img src="https://img.shields.io/npm/v/%40dev-weiqi%2Fwaffle?label=npm" alt="npm"></a>
  <a href="https://central.sonatype.com/namespace/io.github.dev-weiqi.waffle"><img src="https://img.shields.io/maven-central/v/io.github.dev-weiqi.waffle/core?label=maven" alt="Maven Central"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green" alt="授權條款"></a>
</p>

Waffle 擷取 App 的 HTTP 與 Socket 流量，可透過瀏覽器介面或 MCP 用戶端檢查請求、事件與回應，並設定模擬規則。

![All 分頁顯示 HTTP 請求與 Socket 事件](docs/assets/waffle-all-preview.png)

## 為什麼選擇 Waffle

我們原先使用 [Flipper](https://github.com/facebook/flipper) 檢視網路流量。Android 導入 [16 KB 記憶體分頁](https://developer.android.com/guide/practices/page-sizes) 時，既有的 Flipper 整合遇到相容性問題。由於 Flipper 已封存並停止維護，我們開發了 Waffle 來取代 Flipper，並為開發者提供更好的整體使用體驗。

* **接入簡單，支援原生 Android 與 Kotlin Multiplatform（KMP）。** 在 App 啟動時初始化 Waffle，接上現有的 OkHttp 或 Ktor 用戶端，就能查看 HTTPS 流量，裝置不必另外設定代理伺服器或安裝憑證。如果 Android 與 iOS 共用 Ktor 用戶端，只需在共用程式碼中安裝一次 Waffle 外掛。原生 iOS SDK 仍在實驗階段，詳見 [ios 分支](https://github.com/dev-weiqi/waffle/tree/ios)。
* **讓 AI 開發工具驗證改動。** 例如，修改重試邏輯後，可以請 AI 透過 MCP 設定第一次請求回傳 503、第二次回傳 200。操作 App 後，AI 就能從流量紀錄確認是否真的發生重試。

目前公司內部已有五個專案接入 Waffle，開發者也在日常工作中用它檢查流量、驗證 App 行為。

## 使用介面

App 整合 SDK 後，啟動背景服務和App，再到 `http://localhost:9091` 選擇裝置。

* **API**：即時查看請求與回應，檢查標頭、JSON、圖片和動態 WebP，也能辨識模擬回應或複製 cURL 指令。
* **Socket**：查看 Socket.IO 和 WebSocket 的連線、事件內容、ack，以及伺服器推送的訊息。
* **Mocks**：為所選裝置設定 HTTP 模擬回應、延遲、Socket.IO ack 或 WebSocket 回覆，也可以推送事件。

要模擬一筆請求，在 API 選 **Mock this path**。要模擬 Socket 事件的 ack，在 Socket 選 **Mock this ack**。規則由裝置上的 SDK 執行，可依請求內容決定何時套用。

詳見 [模擬規則操作指南](docs/GUIDE.zh-TW.md#mock-編輯器)。

## 透過 MCP 使用 AI 工具

AI 工具可透過 `waffle mcp` 查看流量、編輯規則、推送事件或設定回應斷點。MCP 使用同一個背景服務，App 不必另外整合 SDK。

設定方式、指令範例和資料遮罩範圍見 [MCP 指南](server/daemon/MCP.zh-TW.md)。

## 安裝 Waffle

### 桌面應用程式（macOS）

從 [Releases](https://github.com/dev-weiqi/waffle/releases) 下載安裝檔。Apple Silicon 選 `Waffle-server-mac-aarch64.dmg`，Intel 選 `Waffle-server-mac-x64.dmg`。開啟安裝檔，將 `Waffle.app` 拖曳至 `/Applications`。若要在 App 內更新背景服務，請安裝 [Node.js](https://nodejs.org) 20 以上版本。

也可以用 Homebrew 一併安裝 Waffle 和 Node.js：

```bash
brew install --cask dev-weiqi/tap/waffle
```

從「應用程式」開啟 Waffle 即可檢視流量。背景服務的連接埠可在 App 設定中調整。

⚠️ macOS 發行流程尚未設定 Developer ID 程式碼簽署。如果 macOS 顯示「Waffle 已損毀」，請先確認安裝檔來自本專案的 GitHub Releases，再執行以下指令清除隔離標記：

```bash
xattr -d com.apple.quarantine /Applications/Waffle.app
```

### 網頁介面（npm）

背景服務（daemon）在開發用的電腦上執行，負責提供網頁介面、儲存模擬規則，並維持 Android 裝置的 `adb reverse` 連線。

需要 [Node.js](https://nodejs.org) 20 以上版本。若要連接 Android 裝置，請確認能在終端機直接執行 `adb`。

```bash
npm install -g @dev-weiqi/waffle
waffle start
```

介面會在 [http://localhost:9091](http://localhost:9091) 開啟。也可以不安裝，直接執行：

```bash
npx @dev-weiqi/waffle start
```

如果連接埠 9091 已被占用，Waffle 會提供釋放連接埠的選項，也可以指定其他連接埠：

```bash
PORT=9092 waffle start
```

背景服務預設只監聽 `127.0.0.1`。Android 裝置可透過 `adb reverse` 連線，iOS 模擬器和用 USB 連接的 iPhone 也都能使用 `localhost`。

如果裝置透過 Wi-Fi 連線，請讓背景服務接受區域網路連線，並在 App 設定 `host`。

詳見 [啟動 Waffle](#啟動-waffle)。

```bash
WAFFLE_BIND=0.0.0.0 waffle start
```

更新版本，或安裝指定版本：

```bash
npm install -g @dev-weiqi/waffle@latest
npm install -g @dev-weiqi/waffle@1.2.0
```

## 加入 SDK

Kotlin Multiplatform SDK 支援 OkHttp、Ktor Client、Socket.IO 和 Ktor WebSocket。

加入 `core` 和 App 使用的網路用戶端模組。若某個建置組態不需要啟用 Waffle，可選用對應的 `-noop` 模組，呼叫方式相同。

| 用戶端 | Waffle 套件 |
| --- | --- |
| OkHttp | `io.github.dev-weiqi.waffle:okhttp` |
| Ktor Client | `io.github.dev-weiqi.waffle:ktor` |
| Socket.IO | `io.github.dev-weiqi.waffle:socketio` |
| Ktor WebSocket | `io.github.dev-weiqi.waffle:ktor-ws` |
| 原生 iOS HTTP 與 WebSocket | Swift 套件 `WaffleKit` |
| 原生 iOS Socket.IO | Swift 套件 `WaffleSocketIO` |

原生 iOS SDK 支援 URLSession、Socket.IO 與 `URLSessionWebSocketTask`。Swift 套件未提供 noop 版本。

Xcode 連結設定與封存檢查方式見 [原生 iOS 整合指南](client/ios/README.zh-TW.md#建置組態)。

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

KMP 共用程式碼請將模組加入 `commonMain`：

```kotlin
commonMain.dependencies {
    implementation("io.github.dev-weiqi.waffle:core:$waffleVersion")
    implementation("io.github.dev-weiqi.waffle:ktor:$waffleVersion")
    implementation("io.github.dev-weiqi.waffle:ktor-ws:$waffleVersion")
}
```

### 連線至背景服務

SDK 使用與 USB 傳輸相同的底層 socket 和 WebSocket 實作，自行連到 `localhost:9091`。App 不必為 Waffle 加入 Ktor 引擎，Waffle 也不會註冊引擎，因此不影響 App 的 `HttpClient()` 選擇。

Android App 需要 `android.permission.INTERNET` 權限。

## 啟動 Waffle

App 啟動時呼叫一次 `Waffle.start` 即可。連不上背景服務時，SDK 會在背景重試，App 不會收到連線錯誤。

```kotlin
import dev.weiqi.waffle.core.Waffle

class App : Application() {
    override fun onCreate() {
        super.onCreate()
        Waffle.start(appId = packageName)
    }
}
```

除了 Wi-Fi，其他連線方式都可以使用預設的 `Waffle.start(appId)`：

| App 執行環境 | 連線方式 | 設定 |
| --- | --- | --- |
| Android 裝置／模擬器 | 透過 `adb reverse` 連到 `localhost:9091` | 無（adb 必須位於 PATH 中） |
| iOS 模擬器 | `localhost:9091`（共用 Mac 的回送介面） | 無 |
| 透過 USB 連接的 iPhone | 背景服務透過 usbmuxd 連入 App | 無 |
| 透過 Wi-Fi 連接的任何裝置 | App 連到 Mac 的區域網路 IP | `WAFFLE_BIND=0.0.0.0` + `host` |

**透過 USB 連接 iPhone**

先將 iPhone 與 Mac 配對，再讓 App 保持在前景。Waffle 約在 5 秒後顯示該裝置。

SDK 在 iPhone 的 `127.0.0.1:9092` 監聽，背景服務透過 macOS 內建的 usbmuxd 連入。如果連接埠已被占用，請在兩端設定 `WAFFLE_USB_PORT`。

此 USB 連線僅傳輸 Waffle 流量。App 發出網路請求時，`localhost` 仍指向 iPhone。

使用 Wi-Fi 時，傳入 Mac 的區域網路位址：

```kotlin
Waffle.start(appId = "com.example.app", host = "192.168.1.20")
```

也可以在執行時覆寫，不必重新建置：

```bash
adb shell setprop debug.waffle.port 9092
adb shell setprop debug.waffle.host 192.168.1.20
```

<a id="接入用戶端"></a>

## 設定網路用戶端

OkHttp：

```kotlin
import dev.weiqi.waffle.okhttp.WaffleOkHttp

val okHttp = OkHttpClient.Builder()
    .addInterceptor(WaffleOkHttp.interceptor())
    .build()
```

Ktor 用戶端：

```kotlin
import dev.weiqi.waffle.ktor.WaffleKtor

val ktor = HttpClient(CIO) {
    install(Auth) { /* ... */ }
    install(WaffleKtor) // install last, see below
}
```

> 先安裝 `Auth`、重試等會處理回應的外掛，最後再安裝 `WaffleKtor`。Waffle 命中規則時會直接回傳模擬回應，在 Waffle 之後安裝的外掛無法處理該回應。依這個順序安裝，模擬的 401 回應也能觸發 `Auth` 更新權杖。

Socket.IO：

```kotlin
import dev.weiqi.waffle.socketio.WaffleSocketIO

val raw = IO.socket("https://api.example.com")
val socket = WaffleSocketIO.wrap(raw, "https://api.example.com")

socket.connect()
socket.emit("cart:update", mapOf("sku" to "pro"))
```

如果 App 用同一個事件名稱傳送不同訊息，可在 `on` 傳入 `label`，讓介面以 `event(tag)` 區分訊息。監聽、傳輸和模擬比對都沿用原本的事件名稱。無須顯示標籤時，回傳 null 即可。

```kotlin
socket.on("message", label = { args ->
    args.optJSONObject(0)?.optString("type")?.takeIf { it.isNotEmpty() }
}) { args ->
    // normal listener
}
// server sends: message {"type":"chat",...} → listed as message(chat)
```

Ktor WebSocket 只需安裝一次外掛，即可擷取後續 `webSocket` 呼叫的流量。

```kotlin
import dev.weiqi.waffle.ktorws.WaffleKtorWs

val ktor = HttpClient(CIO) {
    install(WaffleKtorWs)
    install(WebSockets)
}

val session = ktor.webSocketSession("wss://api.example.com/realtime")
session.send("ping")
```

## 模組

| 套件 | 用途 |
| --- | --- |
| `io.github.dev-weiqi.waffle:core` | SDK 連線、裝置識別、模擬規則同步 |
| `io.github.dev-weiqi.waffle:okhttp` | OkHttp 檢視與 HTTP 模擬 |
| `io.github.dev-weiqi.waffle:ktor` | Android、iOS 與 JVM 的 Ktor 用戶端檢視 |
| `io.github.dev-weiqi.waffle:socketio` | Socket.IO 檢視、ack 模擬、推送事件 |
| `io.github.dev-weiqi.waffle:ktor-ws` | Ktor WebSocket 檢視與回覆模擬 |

每個套件都有 API 相同的 `-noop` 對應版本。

## 本機開發

可執行範例 App 測試流量擷取與模擬回應。Android 範例（`sample`）示範如何整合 OkHttp 與 Ktor。Compose Multiplatform 範例（`sample-cmp`）則使用 Ktor，可在 Android 與 iOS 上執行。

```bash
npm run setup
npm start

cd client
./gradlew :sample:installDebug
./gradlew :sample-cmp:installDebug
```

從儲存庫根目錄執行用戶端與伺服器單元測試：

```bash
npm test
```

從儲存庫根目錄執行建置檢查：

```bash
npm --prefix server/daemon run typecheck
npm --prefix server/ui run build
(cd client && ./gradlew :sample:compileDebugKotlin :sample-cmp:compileDebugKotlinAndroid)
```

日常操作見 [使用指南](docs/GUIDE.zh-TW.md)，訊息格式見 [傳輸協定](PROTOCOL.zh-TW.md)。

## 安全性

資料遮罩範圍、限制與背景服務存取注意事項，請見 [MCP 使用指南的安全性說明](server/daemon/MCP.zh-TW.md#安全性)。
