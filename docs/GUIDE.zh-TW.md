[English](GUIDE.md) | 繁體中文

# Waffle

這份指南說明如何查看App 的 HTTP 與 Socket 流量、模擬回應，以及確認 SDK 實際使用了哪條規則。

```
┌─────────────────────┐         ws://host:9091/device        ┌──────────────────────┐
│  App (Android/iOS)  │ ───────────────────────────────────► │  daemon (your Mac)   │
│  KMP SDK plugins    │ ◄────── mock rules / push events ─── │  Node/TS, port 9091  │
└─────────────────────┘                                      └─────────┬────────────┘
                                                                       │ ws /ui + REST
                                                             ┌─────────▼────────────┐
                                                             │  Web UI (browser)    │
                                                             └──────────────────────┘
```

| 目錄        | 內容                                                           |
| --------- | ------------------------------------------------------------ |
| `client/` | Kotlin Multiplatform SDK（採外掛架構）與範例                           |
| `server/` | Node／TS 背景服務（裝置連線、記憶體流量紀錄、自動 `adb reverse`、測試端點）與 React 網頁介面 |

## 環境需求

* Node.js 20 以上、JDK 17 以上。
* Android：`adb` 必須位於 PATH 中。
* iOS：使用 ktor 的 KMP 共用模組，執行範例需要 Xcode。

## 快速開始

```bash
npm run setup                 # first time: install deps and build the UI
npm start                     # start the daemon
open http://localhost:9091
```

已整合 SDK 的App 會在啟動後自動連線。也可以執行下列範例：

```bash
# Android, full demo (okhttp / ktor / socket.io / ktor-ws)
cd client && ./gradlew :sample:installDebug

# Compose Multiplatform sample (ktor only), Android
cd client && ./gradlew :sample-cmp:installDebug

# Compose Multiplatform sample, iOS simulator (no Xcode project needed)
cd client/sample-cmp/ios && ./build-sim.sh
xcrun simctl boot "iPhone 17" && xcrun simctl install booted build/WaffleCmpSample.app
xcrun simctl launch booted dev.weiqi.waffle.samplecmp.ios   # open the sample, then choose an action
```

## 整合 SDK

先依 [README](../README.zh-TW.md#加入-sdk) 整合 SDK。

* 連不上背景服務時，SDK 每 3 秒會在背景重試一次，待傳佇列最多保留 500 則訊息，估算容量上限為 8 MiB，超過時先淘汰最舊的訊息。
  超過 4 MiB 的圖片會略過自動預覽。GET 請求可按「Load image」，由桌面從原始網址載入。
* iOS 實機可直接透過 USB 連到背景服務，不需設定，也可用 `Waffle.start(appId = ..., host = "<Mac LAN IP>")` 透過 Wi-Fi 連線。
* 可在執行時覆寫設定，不必重新建置。優先順序為覆寫值 ＞ `start()` 參數 ＞ 預設值。

```bash
# Android: debug.* properties are settable without root; restart the app afterwards
adb shell setprop debug.waffle.port 9092
adb shell setprop debug.waffle.host 192.168.1.20

# iOS: WAFFLE_HOST / WAFFLE_PORT in the Xcode scheme's environment variables
# JVM: -Dwaffle.port=9092 or WAFFLE_PORT=9092
# daemon: PORT=9092 npm start
```

## 使用網頁介面

在上方工具列可以查看連線狀態、選擇裝置、切換深淺色模式或清除紀錄。搜尋框可依 URL、HTTP 方法、狀態、事件名稱或訊息內容搜尋。

### API 分頁

* 即時表格顯示時間（點擊欄位標題可反轉排序）、方法、狀態、URL、大小與耗時。`okhttp`／`ktor` 標章表示使用的函式庫，紫色 **MOCK** 標章表示模擬資料。
* 點選一筆紀錄可查看 URL、查詢參數、標頭與內容。JSON 會自動排版，可以收合或複製。
* 在 JSON Tree 中，帶時區的 ISO 時間戳記下方會有虛線。將滑鼠移上去，或用鍵盤移到該處，即可查看本機時間和 UTC 時差。按 Esc 可關閉提示。

  選取文字、複製或切到 Raw 時都會保留原值，沒有時區的日期和數字也不會換算。
* **Copy cURL** 依擷取內容產生指令，複製後另行執行才會送出請求。
* **Mock this path** 會以請求方法、路徑與實際回應內容預填規則。

### Socket 分頁

* 標籤顯示每個 socket（socket.io／ktor-ws）及其狀態。
* 事件串流中，↑ 代表用戶端送出，↓ 代表伺服器傳入。點選事件可查看訊息內容和 ack。
* 送出事件可使用 **Mock this event's ack**，傳入事件可使用 **Prefill push form**。
* **Push Server → Client event** 可模擬伺服器推送事件，觸發 App 的監聽器。可指定一條連線或傳給裝置上的所有連線，ktor-ws 會收到文字訊框。

### Mock 編輯器

HTTP 規則在 API 分頁編輯，Socket 規則在 Socket 分頁編輯。背景服務依裝置儲存規則，再同步給裝置上的 SDK。背景服務斷線時，SDK 會清除啟用中的規則，恢復 App 原有的網路行為。

* **HTTP rules**：比對方法（ANY 表示任意方法）與完整請求路徑，使用指定的狀態、標頭及內容回應，可選擇加入延遲。命中的請求不會送到網路。
* 內容與 socket 負載會在每次命中時展開 `${randomId}`、`${now}`（ISO-8601 UTC）及 `${randomString(min~max)}`。
* **Socket.IO**：*sio ack* 依名稱攔下送出的事件，在裝置上以規則指定的資料呼叫 ack。若要傳多個參數，請使用 JSON 陣列。可設定回覆延遲。
* **Ktor WebSocket**：*ws reply* 會攔下含有指定文字的傳出訊框，再將模擬回覆當作傳入訊框交給 App。這類規則也可設定延遲。
* 取消勾選即可暫停使用規則。
* 停止輸入後，編輯器會自動儲存變更，並在面板底部顯示儲存狀態。

**從流量建立規則**

* **Mock this path** 預設僅使用路徑條件（**Path only**）。若要區分同一路徑的請求，先從選單勾選查詢參數、完整的 JSON 物件或兩者，再按主按鈕建立規則。

  路徑中的 `{id}` 可比對單一區段，例如 `/users/{id}`。
* **Mock this ack** 預設只比對事件名稱（**Event only**）。若第一個送出的參數是 JSON 物件，可從選單加入欄位條件。
* **Break on this path** 只比對 HTTP 方法與路徑，忽略查詢參數與內容。按 **Remove breakpoint** 可移除斷點。

**調整比對條件與回應**

展開 **Request conditions**，即可組合 **Request headers**、**Query parameters** 和 JSON **Body conditions**。標頭可以手動輸入，也可以從最近一筆符合方法與路徑的請求中選取。

指定的條件必須全部符合，額外的物件欄位不影響比對。

裝置上的 SDK 必須支援所選條件。

條件區預設收合。從流量帶入條件時，編輯器會自動開啟對應分頁，同時帶入查詢參數和內容時會選取 **Body**。

瀏覽器會依裝置記住各條規則的分頁和展開狀態，重新開啟面板或整理頁面後仍會保留。

回應內容和延遲在回應區設定。要沿用現有規則，可按 **Copy** 再編輯回應。

如需修改特定 JSON 欄位，可用 MCP 的 `copy_mock_with_fields` 建立副本。副本預設停用，只屬於所選裝置，原規則不受影響，也無須更新 SDK。

詳見 [複製並修改 JSON 欄位](../server/daemon/MCP.zh-TW.md#複製並修改-json-欄位)。

## 測試端點（背景服務提供，供範例使用）

| 端點                       | 行為                                                 |
| ------------------------ | -------------------------------------------------- |
| `ANY /test/echo`         | 回傳收到的方法、標頭與內容                                      |
| `GET /test/users/:id`    | 模擬使用者 JSON                                         |
| `GET /test/slow?ms=1500` | 延遲後回應                                              |
| `GET /test/error`        | 回應 500                                             |
| `GET /test/sse`          | Server-Sent Events：每隔 400 毫秒送出一次，共 5 次             |
| `ws /test/ws`            | 回傳收到的文字訊框                                          |
| socket.io `chat:send`    | 以 `{ok,echo,ts}` 確認並廣播 `chat:new`，`echo` 會以收到的輸入確認 |

## 疑難排解

* **找不到裝置**：確認背景服務正在執行，且 `adb devices` 有列出裝置（背景服務每 5 秒執行一次 `adb reverse tcp:9091 tcp:9091`）。Android 須確認允許明文傳輸，Wi-Fi 連線須檢查 `host`、網路與連接埠 9091 的防火牆設定。
* **介面只顯示純文字**：執行 `cd server/ui && npm run build`，再重新整理。
* **缺少 HTTPS 內容**：攔截發生在 TLS 之前，不需要憑證。可能是用戶端實例未安裝外掛。
* **SSE／串流**：101 協定升級回應會原樣通過。`text/event-stream` 內容會隨 App 讀取而擷取，但 ktor 的 `client.sse { }` 呼叫只記錄狀態與標頭。
* **重新啟動後紀錄消失**：流量只儲存在記憶體（最多 2000 筆訊息），模擬規則則保存在 `~/.waffle/mocks.json`。
* **內容遭截斷**：超過 1 MB 的內容會被截斷並標記，二進位內容只記錄大小。

## MCP

AI 工具可透過 `waffle mcp`（stdio）設定 HTTP 查詢參數、請求內容或 Socket 訊息的比對條件，也能設定回應斷點。

設定方式和範例見 [MCP 指南](../server/daemon/MCP.zh-TW.md)。

MCP 與網頁介面共用規則和流量紀錄。透過 MCP 清除流量時，所有裝置的紀錄都會一併清除。

## 開發

```bash
cd server/daemon && npm run typecheck    # daemon type check
cd server/ui && npm run dev              # UI dev mode (proxies to 9091)
cd client && ./gradlew build             # all SDK modules and tests, incl. iOS
cd client && ./gradlew :ktor-ws:wsDebug  # ktor-ws smoke test (needs a running daemon)
```

傳輸協定：[PROTOCOL.zh-TW.md](../PROTOCOL.zh-TW.md)。
