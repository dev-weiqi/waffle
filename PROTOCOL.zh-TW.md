[English](PROTOCOL.md) | 繁體中文

# Waffle 傳輸協定 v1

每個 WebSocket 文字訊框包含一個 JSON 物件，以 `type` 欄位識別訊息種類。

背景服務預設在連接埠 9091 提供下列入口。

| 路徑 | 用途 |
| --- | --- |
| `/device` | SDK（裝置端）連線入口 |
| `/ui` | 網頁介面連線入口（唯讀串流） |
| `/api/*` | 介面操作的 REST API（模擬規則、推送事件、清除） |
| `/test/*` | 範例 App 使用的 HTTP 測試端點 |
| `/test/ws` | 一般 WebSocket 回音測試端點 |
| `/socket.io` | socket.io 測試伺服器 |
| `/` | 介面靜態檔案 |

**透過 USB 連接 iOS 實機**

usbmuxd 只能由電腦連入裝置，所以由 SDK 在 `127.0.0.1:9092` 監聽，背景服務主動連線並送出 WebSocket 交握請求（`GET /device`）。兩端都可用 `WAFFLE_USB_PORT` 指定連接埠。交握完成後，訊息格式與其他連線相同。

SDK 一次只接受一條連線。如果 SDK 已主動連上 `/device`，SDK 會關閉後續的 USB 連線請求。背景服務每 5 秒重試一次。

時間戳記是從 Unix epoch 起算的毫秒數。訊息內容以字串表示，二進位內容則記為 `null`。超過 **1 MB** 時，SDK 會截斷內容並加上 `bodyTruncated: true`。

## 裝置 → 背景服務

外掛新增支援的功能時，SDK 會透過現有連線重新傳送 `hello`，列出目前支援的所有功能。背景服務據此更新裝置資訊，再將適用的模擬規則送到裝置。

### `hello`

裝置建立連線後先傳送此訊息。

```json
{
  "type": "hello",
  "deviceId": "279f756",
  "deviceName": "sdk_gphone64_arm64",
  "platform": "android",
  "appId": "dev.weiqi.waffle.sample",
  "sdkVersion": "1.0.0",
  "capabilities": [
    "http",
    "socketio",
    "ktor-ws"
  ]
}
```

### `http-request`

請求與回應分別傳送，以相同 ID 關聯。

```json
{
  "type": "http-request",
  "id": "<uuid>",
  "method": "GET",
  "url": "https://host/path?q=1",
  "headers": {
    "Accept": "application/json"
  },
  "body": null,
  "bodySize": 0,
  "bodyTruncated": false,
  "library": "okhttp",
  "timestamp": 0
}
```

### `http-response`

傳輸失敗時，`status` 為 0，`error` 記錄錯誤訊息。

選填欄位 `delayedMs` 表示僅延遲規則加在真實請求上的延遲時間。

```json
{
  "type": "http-response",
  "id": "<uuid>",
  "status": 200,
  "headers": {},
  "body": "{...}",
  "bodySize": 18879,
  "bodyTruncated": false,
  "durationMs": 115,
  "mocked": false,
  "error": null,
  "timestamp": 0,
  "delayedMs": 0
}
```

### `socket-status`

`transport` 為 `socketio` 或 `ktor-ws`，`status` 為 `connected` 或 `disconnected`。

```json
{
  "type": "socket-status",
  "connectionId": "<uuid>",
  "transport": "socketio",
  "url": "http://host",
  "status": "connected",
  "timestamp": 0
}
```

### `socket-event`

用戶端傳出事件時，`direction` 為 `out`，接收事件時為 `in`。Ktor WebSocket 訊框的事件名稱固定為 `message`。

App 可在 Socket 監聽器設定顯示標籤。介面以 `event(label)` 顯示，規則比對與事件注入仍使用原始的 `event`。

```json
{
  "type": "socket-event",
  "id": "<uuid>",
  "connectionId": "<uuid>",
  "transport": "socketio",
  "direction": "out",
  "event": "chat:send",
  "payload": "[\"hello\"]",
  "mocked": false,
  "timestamp": 0,
  "label": null
}
```

### `socket-ack`

ack 使用對應傳出事件的 ID。

```json
{
  "type": "socket-ack",
  "id": "<emit uuid>",
  "payload": "[...]",
  "mocked": false,
  "timestamp": 0
}
```

### `breakpoint-hit`

只有非串流的文字回應可以暫停。App 會等待背景服務處理命中的斷點。方法與 URL 用來識別請求，回應狀態碼、標頭與內容可供修改。

```json
{
  "type": "breakpoint-hit",
  "id": "<uuid>",
  "ruleId": "b1",
  "phase": "response",
  "method": "GET",
  "url": "https://host/path",
  "status": 200,
  "headers": {},
  "body": "...",
  "library": "okhttp",
  "timestamp": 0
}
```

## 背景服務 → 裝置

### `mock-rules`

裝置連線或規則變更時，背景服務會傳送整組規則，取代裝置原有的設定。

```json
{
  "type": "mock-rules",
  "http": [
    {
      "id": "r1",
      "enabled": true,
      "method": "GET",
      "urlPattern": "/api/characters/3",
      "status": 200,
      "headers": {},
      "body": "{...}",
      "delayMs": 0
    }
  ],
  "socket": [
    {
      "id": "s1",
      "enabled": true,
      "transport": "socketio",
      "event": "chat:send",
      "ackPayload": "[{\"ok\":true}]",
      "delayMs": 0
    }
  ]
}
```

#### HTTP 比對條件

比對原始請求路徑，排除 scheme、host、query 與 fragment。方法為 null 時不限 HTTP 方法。空路徑規則不會命中。

完整的 `{name}` 區段可比對一個非空的編碼路徑區段。名稱須符合 `[A-Za-z_][A-Za-z0-9_]*`，其餘區段按字面比對。路徑範本需要 `http-path-templates`。

* `requestHeaders`：攔截時必須包含所有指定標頭。名稱不分大小寫，值必須完全相符。同名標頭只要有一個值符合即可。空物件不設條件，非空條件需要 `http-header-mocks`。回應標頭另行設定。
* `queryParams`：鍵與值先進行百分比解碼，再以字串比對，區分大小寫。`+` 解碼為空格。所有指定條件都必須符合，額外參數可忽略。重複的鍵只要有一個值符合即可。空字串可比對 `?key` 或 `?key=`，但鍵必須存在。非空條件需要 `http-query-mocks`。
* `bodyMatch`：以字串表示的 JSON 物件。請求內容必須完整、可安全讀取，且在擷取上限內。缺少內容、內容截斷、二進位資料或無法重讀的內容，都無法符合非空條件。此功能需要 `http-body-mocks`。

所有指定條件都必須符合。附帶條件的規則優先於僅比對路徑的規則，不受清單位置影響。同組內使用第一條符合的規則。未命中時照常送出請求。

#### Socket 比對條件

* `socketio`：命中的事件不會送往伺服器。SDK 以 `ackPayload` 的 JSON 參數陣列呼叫 ack。

  若 `pushEvent` 含非空白事件名稱，SDK 會等待 `delayMs`，展開 `pushPayload` 參數陣列中的預留位置，再向 App 的監聽器推送事件。此模式會忽略 `ackPayload`，也不呼叫 ack。
* `ktor-ws`：以 `event` 比對傳出文字訊框中的子字串。命中時攔截訊框，改以 `ackPayload` 作為傳入訊框。`pushEvent` 與 `pushPayload` 不適用。

選填欄位 `payloadMatch` 是以字串表示的 JSON 物件，需要 `socket-payload-mocks`。Socket.IO 僅比對送出的第一個參數，忽略 ack 回呼與其餘參數。WebSocket 除了比對事件子字串，也會比對傳出的 JSON 文字訊框。無效或非物件的內容只能使用無條件規則。

#### JSON 條件與同步

`bodyMatch` 與 `payloadMatch` 會遞迴比對物件中指定的欄位。陣列須完全相符，包括陣列內物件的所有欄位。比對時區分 JSON 型別，數字則依數值比對（`2` 等於 `2.0`）。缺少欄位與值為 null 的意義不同。

省略條件、設為 null、空白字串或空物件時，不限制內容。無效條件不會命中。

Socket 規則優先採用附帶條件的規則，同組內採用第一條符合的規則。

SDK 在 `hello.capabilities` 宣告支援的功能。缺少任何必要功能時，背景服務會略過整條規則，避免舊版 SDK 忽略條件而誤判。無效草稿可儲存與匯出，但不會同步。

命中時，SDK 會展開 `body` 與 `ackPayload` 中的 `${randomId}`、`${now}`（ISO-8601 UTC）和 `${randomString(min~max)}`。隨機字串長度介於指定的整數上下限之間，含兩端。

背景服務依 App ID 儲存共享規則，將其排在裝置專屬規則之前，並在傳送前移除 `starred`。`name` 與 `createdAt` 會原樣傳送，SDK 會忽略這兩個欄位。

### `push-event`

模擬伺服器傳入事件。`connectionId` 為 null 時，事件會傳給裝置上的所有連線。

```json
{
  "type": "push-event",
  "connectionId": null,
  "event": "chat:new",
  "payload": "{\"msg\":\"hi\"}"
}
```

### `breakpoint-rules`

取代裝置的所有斷點規則。路徑必須完全相符，方法為 null 時可比對任何 HTTP 方法。

SDK 只在連線期間暫停回應，暫停時間點在 App 讀取之前。背景服務斷線時，SDK 會原樣放行所有暫停中的請求。

```json
{
  "type": "breakpoint-rules",
  "rules": [
    {
      "id": "b1",
      "enabled": true,
      "method": "GET",
      "urlPattern": "/api/orders",
      "phase": "response"
    }
  ]
}
```

### `breakpoint-resolve`

使用命中 ID 處理暫停中的回應。`resume` 會套用所有非 null 的修改，再將回應交給 App。`abort` 會讓此次請求失敗。

```json
{
  "type": "breakpoint-resolve",
  "id": "<hit uuid>",
  "action": "resume",
  "status": 200,
  "headers": {},
  "body": "..."
}
```

## 背景服務 ↔ 介面

### WebSocket `/ui`

連線建立後，背景服務會先傳送 `init` 快照。每筆裝置資料包含 `hello` 的欄位與目前的 `connected` 狀態。

```json
{
  "type": "init",
  "devices": [],
  "entries": [],
  "mocksByDevice": {},
  "breakpointsByDevice": {},
  "pausedHits": []
}
```

每筆流量紀錄包含 `deviceId` 與 `message`。模擬規則與斷點規則皆依裝置 ID 分組。每筆暫停的回應包含 `deviceId`，以及存於 `hit` 的原始 `breakpoint-hit` 訊息。

快照之後，介面會逐則接收下列訊息。`/ui` 串流傳送未遮罩的資料。

| `type` | 欄位 | 用途 |
| --- | --- | --- |
| `server-info` | `dev` | 背景服務的建置模式 |
| `event` | `deviceId`, `message` | 新增流量紀錄 |
| `device-status` | `deviceId`, `connected` | 連線狀態。裝置連線時另附 `info`。 |
| `device-deleted` | `deviceId` | 移除裝置 |
| `mocks-changed` | `deviceId`, `mocks` | 更新後的 HTTP 與 Socket 規則 |
| `entries-cleared` | 無 | 所有流量已清除 |
| `http-entries-cleared` | 無 | HTTP 紀錄已清除 |
| `socket-entries-cleared` | 無 | Socket 紀錄已清除 |
| `breakpoints-changed` | `deviceId`, `rules` | 更新後的斷點規則 |
| `breakpoint-hit` | `deviceId`, `hit` | 回應已暫停 |
| `breakpoint-resolved` | `deviceId`, `id` | 回應已放行或中止 |
| `breakpoints-released` | `deviceId` | 裝置已斷線，暫停的請求已放行 |

### REST 查詢

#### `GET /api/entries`

回傳唯讀快照。`entries` 陣列的每筆紀錄都包含 `deviceId` 與 `message`。

| 選填參數 | 用途 |
| --- | --- |
| `deviceId`, `appId`, `id`, `type` | 依裝置、App、訊息 ID 或流量類型（`http` 或 `socket`）篩選。 |
| `method`, `status`, `urlContains` | 在同一裝置內比對 HTTP 請求與對應的回應。 |
| `event`, `connectionId` | 依事件名稱或連線篩選 Socket 事件與對應的 ack。 |
| `bodyContains` | 搜尋每則訊息的 body、payload 或 params。 |
| `limit` | 取篩選後最後 N 則訊息。 |

預設遮罩標頭、body、payload、params 與 URL 中的已知敏感資料。指定 `redact=0` 可取得原始資料。

#### `GET /api/state`

回傳 `devices`、`entryCount`、`mocksByDevice`、`breakpointsByDevice` 與 `pausedHits`。其中 `pausedHits` 的格式與 WebSocket 快照相同。

狀態查詢預設回傳原始資料。MCP 使用 `redact=1` 遮罩已知敏感資料。

### 規則與事件

| 端點 | JSON 請求欄位 | 行為 |
| --- | --- | --- |
| `PUT /api/mocks` | `deviceId`, `http`, `socket` | 取代該裝置的所有模擬規則。 |
| `POST /api/push-event` | `deviceId`, `connectionId`, `event`, `payload` | 推送事件。連線 ID 為 null 時，傳給該裝置的所有連線。 |
| `PUT /api/breakpoints` | `deviceId`, `rules` | 取代該裝置的斷點規則。 |
| `POST /api/breakpoints/resolve` | `deviceId`, `id`, `action` | 放行或中止暫停中的回應。 |

背景服務依 `appId` 儲存標為 `starred: true` 的規則，並分享給使用同一 App 的所有裝置，包括之後才連線的裝置。

處理斷點時，使用命中紀錄的 ID，並將 `action` 設為 `resume` 或 `abort`。放行時可選填 `status`、`headers` 或 `body` 修改回應。

### 清除流量與移除裝置

| 端點 | 行為 |
| --- | --- |
| `DELETE /api/entries` | 清除所有流量，並原樣放行暫停中的回應。 |
| `DELETE /api/entries/http` | 清除 HTTP 紀錄，並原樣放行暫停中的回應。 |
| `DELETE /api/entries/socket` | 清除 Socket 事件與 ack。 |
| `DELETE /api/devices/offline` | 移除離線裝置與其專屬模擬規則。 |
| `DELETE /api/devices/<deviceId>` | 移除指定裝置。裝置在線時一併中斷連線。 |

## MCP

`waffle mcp` 透過 stdio 提供上述 REST 功能，不新增裝置訊息，也不需要為 MCP 修改 SDK。工具涵蓋流量、HTTP 與 Socket 模擬、事件注入及回應斷點。

MCP 查詢狀態時會使用 `redact=1`，讀取的流量也一律經過遮罩。若有自訂的敏感欄位，請在背景服務設定。只有已知欄位與格式會被遮罩，其他機密資料和圖片內容仍可能出現。

設定與參數見 [MCP 說明](server/daemon/MCP.zh-TW.md)。

## Mock 同步證據

宣告 `mock-observability` 的 SDK 接受 `mock-rules` 的選填 revision。

SDK 套用整組規則後，會確認收到的版本。

```json
{
  "type": "mock-rules-applied",
  "revision": "..."
}
```

請求命中時，SDK 會回報規則 ID 與版本。

```json
{
  "type": "mock-hit",
  "ruleId": "...",
  "revision": "...",
  "timestamp": 0,
  "entryId": "<uuid>"
}
```

`entryId` 是選填欄位，可為 null，記錄選中這條規則的 `http-request` 或 `socket-event` 的 ID。命中未附 `entryId`，或 `entryId` 不是 1 至 64 個字元的字串時，背景服務仍會計入這筆命中，但不記錄 ID。

命中只表示選中規則，不代表回覆成功完成或 UI 驗證通過。這些是控制訊息，不加入流量表。

背景服務只接受目前 WebSocket 連線與同步 revision 的回報。重連或送出內容不同的規則會使舊確認失效。

在同一條連線上再次送出相同的規則時，revision 維持不變。外掛註冊 capability 後，SDK 會重送 `hello` 而觸發這種情況，維持 revision 可避免傳送中的命中被捨棄。

註冊 capability 也可能讓原本被過濾的規則生效，此時 revision 會改變。命中若附帶同一條連線先前八個 revision 之一，且選中的規則內容與目前的 revision 相同，背景服務仍會計入這筆命中。規則在這期間被修改過時，命中會被捨棄。

命中紀錄最多保留 1000 筆，重啟後清空。舊版 SDK 會忽略 revision，背景服務會將這些裝置標為不支援。

### HTTP 依次回覆

`HttpMockRule.sequence` 為選填物件。以下為欄位值範例。

```json
{
  "steps": [
    {
      "status": 503,
      "headers": {},
      "body": "retry",
      "delayMs": 0
    },
    {
      "status": 200,
      "body": "ok"
    }
  ],
  "onExhausted": "last",
  "resetToken": ""
}
```

每步可設定 `status`、`headers`、`body`、`delayMs`，預設為 200、空標頭、空內容與 0。步驟數為 1 至 100，延遲為 0 至 300000 毫秒，不可搭配 `delayOnly`。

背景服務僅將序列規則傳送至支援 `http-sequences` 的裝置。命中時，SDK 會以原子操作分配步驟，再等待該步驟指定的延遲時間。未命中的請求不消耗步驟。

序列執行完畢後，`last` 會重複最後一步，`loop` 會從頭開始，`stop` 會讓後續命中的請求失敗，不會連到真實伺服器。

同步規則或重新連線都會保留目前進度。修改序列或 `resetToken`、刪除規則或重新啟動 App 才會重設。多個請求同時執行時，SDK 依命中順序分配步驟。

`mock-hit.stepIndex` 是選填欄位，記錄 SDK 為這次請求分配的步驟編號，從 0 起算。這個編號無法用來判斷回應是否完成。`GET /api/mock-progress?deviceId=...&ruleId=...` 回傳支援狀態、連線、同步狀態及近期命中。

### 定時 SSE 模擬回覆

`HttpMockRule.sse` 為選填物件。以下為欄位值範例。

```json
{
  "events": [
    {
      "data": "first",
      "event": "message",
      "id": "1",
      "retry": 1000,
      "delayMs": 0
    },
    {
      "data": "done",
      "delayMs": 1000
    }
  ],
  "ending": "close"
}
```

這類規則需要 `http-sse-mocks`，狀態碼必須是 200，也不能同時設定 `sequence` 或 `delayOnly`。裝置不支援時，背景服務會略過整條規則。

* `events` 可包含 1 至 1000 筆事件。`data` 預設為空字串，`delayMs` 預設為 0，其餘事件欄位皆可省略。
* 每筆 `data` 最多 524288 個字元。`event` 和 `id` 各最多 1024 個字元，不可含 CR、LF 或 NUL。
* `delayMs` 和 `retry` 都是毫秒數，只接受 0 至 300000 的整數。

每次命中都會開啟獨立串流，從第一筆事件開始。規則的 `delayMs` 決定多久後送出回應標頭。事件的 `delayMs` 則是兩筆事件之間的最短間隔，第一筆從送出標頭後起算。讀取速度與排程都可能延長實際間隔。

SDK 送出事件時才展開預留位置。多行內容會分成多個 `data:` 行，再以空行結束事件。`retry` 是給用戶端的重連間隔提示。

最後一筆事件送出後，串流依 `ending` 設定結束。

* `close`：正常結束。
* `open`：保持連線，直到呼叫端取消或逾時。
* `disconnect`：讓後續讀取失敗，緩衝區中尚未讀取的資料可能遺失。

SDK 固定以 UTF-8 傳送 `text/event-stream`，並移除 `Content-Length` 和 `Transfer-Encoding`。

紀錄只包含回應標頭，body 為 null。規則命中無法證明用戶端已讀完事件。

呼叫端取消時，SDK 會關閉模擬串流。用戶端若依原有策略重試或重連，可能會開啟另一條串流。

Ktor 遇到 `SSEClientContent` 時沿用原有的 SSE 回應轉接器，直接讀取串流時則使用 `ByteReadChannel`。如果引擎使用無法辨識的轉接器，SDK 會讓回應原樣通過。

OkHttp 的模擬串流支援取消與讀取逾時。兩種用戶端都沿用原本的方式處理真實串流。

### 原生 Swift 驗證支援

`ios` 分支的 Swift SDK 使用相同的同步版本（`revision`）及控制訊息（`mock-rules-applied`、`mock-hit`）。`mock-hit` 可包含從 0 起算的 `stepIndex`，用來識別命中的序列步驟。

Swift SDK 同樣支援 HTTP 規則的 `sequence` 與 `sse` 欄位。功能協商和不支援規則的處理方式與 Kotlin SDK 相同，無須新增 iOS 專用訊息。
