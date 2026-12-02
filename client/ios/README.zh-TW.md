[English](README.md) | 繁體中文

# 原生 iOS 整合

Waffle 的原生 iOS SDK 可擷取 App 的 HTTP 與 Socket 流量，並模擬回應。

整合前可先執行 [iOS 範例](../ios-sample/README.zh-TW.md)。

透過 Swift Package Manager 加入 SDK，並依 App 使用的網路用戶端選擇套件產品：

| 產品 | 整合對象 |
| --- | --- |
| `WaffleKit` | Apple `Foundation.URLSession` HTTP 與 `URLSessionWebSocketTask` |
| `WaffleSocketIO` | `Socket.IO Client Swift` 流量 |

在 Xcode 選擇 **File > Add Package Dependencies**，輸入 `https://github.com/dev-weiqi/waffle.git`，並選擇 `ios` 分支。HTTP 請連結 `WaffleKit`，App 使用 Socket.IO 時，另連結 `WaffleSocketIO`。

使用本機原始碼時，選擇 **File > Add Local Package**，並選取包含 `Package.swift` 的儲存庫根目錄。

Git 標籤 `ios/1.0.0` 對應 Waffle 1.0.0 的原生 SDK。在 Xcode 選擇該標籤的 commit SHA，即可固定版本。

## Build Configuration（Debug／Release）

在需要使用 Waffle 的建置組態中連結 Swift 套件產品。套件未提供 noop 版本。條件編譯只控制匯入與呼叫，無法移除已連結的產品。Xcode 的 **Do Not Embed** 設定也會保留連結。

下列範例選用 Debug 示範如何依組態整合。若要從 AdHoc 與 Release 排除 Waffle，請僅在 Debug 啟用所選旗標（`DEBUG` 或 `DEVELOPMENT`）。共用介面應避免依賴 Waffle 型別，排除的組態則沿用原有網路實作。

連結器設定與封存檢查見 [安全性](#安全性)。

## 啟動 SDK

在建立 HTTP 或 Socket 用戶端前呼叫一次 `Waffle.start`。若要用空白 SwiftUI 專案測試，先開啟 Waffle 桌面版，再用以下內容取代 App 入口檔。專案中只保留一個 `@main`。

```swift
import SwiftUI
#if DEBUG
import WaffleKit
#endif

@main
struct GuideApp: App {
    let session: URLSession
    @State private var result = "Ready"

    init() {
        #if DEBUG
        Waffle.start(appID: Bundle.main.bundleIdentifier ?? "com.example.app")
        #endif
        let configuration = URLSessionConfiguration.default
        #if DEBUG
        Waffle.configure(configuration)
        #endif
        session = URLSession(configuration: configuration)
    }

    var body: some Scene {
        WindowGroup {
            VStack {
                Text(result)
                Button("Send request") {
                    Task {
                        do {
                            let url = URL(string: "http://127.0.0.1:9091/test/echo")!
                            let (_, response) = try await session.data(from: url)
                            if let http = response as? HTTPURLResponse {
                                result = "HTTP \(http.statusCode)"
                            }
                        } catch {
                            result = error.localizedDescription
                        }
                    }
                }
            }
        }
    }
}
```

以 Debug 在模擬器執行，等裝置出現在 Waffle 後按下 **Send request**。App 應顯示 `HTTP 200`，Waffle 的 API 分頁應出現 `GET /test/echo`。為這筆請求建立並啟用狀態碼為 `503` 的模擬規則，等規則同步後再按一次，確認顯示 `HTTP 503`。停用規則後重試，應恢復為 `HTTP 200`。

模擬器預設連到 `127.0.0.1:9091`。

使用實機時，請以 `WAFFLE_BIND=0.0.0.0` 啟動背景服務，並在 Xcode scheme 將 `WAFFLE_HOST` 設為 Mac 的區域網路 IP。`WAFFLE_PORT` 可覆寫預設連接埠 `9091`。

## 使用 URLSession 傳送 HTTP

HTTP 使用 Apple Foundation，不依賴第三方網路函式庫。建立 session 前，先將 App 的 `URLSessionConfiguration` 傳入 `Waffle.configure`：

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

在既有網路層使用此 `URLSession`，即可沿用 App 原有的請求建構、解碼與身分驗證流程。設定後可檢視流量、模擬 HTTP 回應、設定僅延遲規則、使用預留位置及設定回應斷點。

## Socket.IO

套件整合 `Socket.IO Client Swift`。將既有的 `SocketIOClient` 傳入 `WaffleSocketIO.wrap`，再透過回傳的 `WaffleSocket` 註冊監聽器與傳送事件：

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

連線期間，App 必須保留 `SocketManager` 的參照。

Socket.IO 檢視、ack 模擬、事件回覆模擬、標籤與背景服務推送事件，都透過 `WaffleSocket` 運作。

新增程式碼時，也可以讓 SDK 建立並持有 manager：

```swift
let socket = WaffleSocketIO.socket(url: socketURL, config: socketConfig)
socket.connect()
```

## 原生 WebSocket

以 `URLSessionWebSocketTask` 為基礎的程式碼，請改為建立 `WaffleWebSocket`：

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

管理該連線的元件關閉連線時，呼叫 `socket.cancel()`。

原生 WebSocket 檢視、回覆模擬與背景服務推送事件，都使用目前的背景服務協定。

## 失敗時的行為

遇到不支援的流量或 SDK 錯誤時，Waffle 保留 App 原有的網路行為。規則訊息格式錯誤或背景服務斷線時，會清除受影響的啟用規則。明確命中的 Mock、延遲與斷點則依設定改變流量。

## 驗證流程

SDK 會回報規則命中並確認規則同步，透過 `mock-observability`、`http-sequences` 與 `http-sse-mocks` 宣告支援的功能。

**HTTP 回應序列**

每當請求命中序列規則，SDK 會以原子操作分配一個步驟。符合條件的背景請求也會消耗步驟。序列結束後可重複最後一步、從頭開始，或讓後續請求失敗。選擇停止時，SDK 會在本機回報錯誤，不會向後端發送請求。

重送相同規則或暫時中斷連線都會保留序列進度。修改序列或 `resetToken`、刪除規則或重新啟動 App 時，進度才會重設。

**定時 SSE 串流**

SDK 透過 `URLProtocol` 依事件設定的延遲傳送 UTF-8 訊框。事件支援選填欄位 `event`、`id`、`retry`，以及 `data` 內的預留位置。

SDK 會移除回應標頭 `Content-Length` 與 `Transfer-Encoding`。

每個請求都從第一筆事件開始。最後一筆事件送出後，可正常關閉串流、維持連線直到呼叫端取消或逾時，或回報斷線錯誤。取消請求時，SDK 會停止傳送後續事件。

串流紀錄不含回應內容。命中紀錄僅表示 SDK 已選取規則，回應是否完成及介面是否正確顯示仍須另行驗證。

參數化情境、驗證工作階段、`wait_for_hits` 與 `export_run_summary` 的用法見 [MCP 流程](../../server/daemon/MCP.zh-TW.md)。

## 安全性

以下範例說明如何只在 Debug 連結 Waffle，並檢查發行組態的封存檔。

資料遮罩範圍及背景服務存取限制，見 [MCP 安全性說明](../../server/daemon/MCP.zh-TW.md#安全性)。

### Xcode 設定

以下為 `WaffleKit.o` 的實測設定。套件仍會在各組態建置，只有 Debug 連入 App。

1. 關閉 Xcode，開啟 `<App>.xcodeproj/project.pbxproj`。在 `XCSwiftPackageProductDependency` 找到 `productName = WaffleKit;`，記下產品 ID，保留這筆定義與套件來源。
2. 從 App target 的 `PBXFrameworksBuildPhase.files` 移除 `WaffleKit in Frameworks`，並刪除對應的 `PBXBuildFile`。若該 target 的 `packageProductDependencies` 也列出上述產品 ID，一併移除該項。保留它可能造成 Debug 重複連結，或讓發行版仍連入 SDK。
3. 在 `objects` 新增一筆 `PBXTargetDependency`，將 `productRef` 設為步驟 1 的產品 ID。把這筆新物件的 ID 加入 App target 的 `dependencies`。重新開啟 Xcode，確認 Build Phases 的 Target Dependencies 有 WaffleKit，Link Binary With Libraries 沒有它。
4. 僅在 Debug 的 Other Linker Flags 加入 `"$(BUILT_PRODUCTS_DIR)/WaffleKit.o"`，保留既有旗標與 `$(inherited)`。AdHoc／Release 不得繼承此路徑。

若透過 General > Frameworks 重新加入 WaffleKit，AdHoc 與 Release 也會連結該套件，且建置過程不會回報錯誤。

首次設定及更新 SDK 後，請清除建置產物並重新建置，以免物件檔變更後仍沿用先前的連結結果。

### 驗證

1. 在 App target 的 Build Settings 啟用 **Write Link Map File**。先建置 Debug，確認能擷取流量，並在建置紀錄中確認 App 的連結指令包含 `WaffleKit.o`。若 Xcode 產生 `.debug.dylib`，請查看該動態庫的連結指令。
2. 在 Edit Scheme > Archive 分別選取 Release 和 AdHoc（若有），各執行一次 Product > Archive。從每次建置紀錄的 App 連結指令找到 `-map -Xlinker` 後的 Link Map 路徑，立即檢查該檔案。兩份 Link Map 的物件檔清單都應沒有 `WaffleKit.o`。若仍有，請重新檢查步驟 2 的兩處參照和發行組態繼承的 Other Linker Flags。

封存時可能移除符號，單靠 `nm` 搜尋不到 WaffleKit 無法證明已排除 SDK。以上僅驗證 WaffleKit。使用 `WaffleSocketIO` 時，請另行檢查該產品及其相依項目。
