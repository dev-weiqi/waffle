[English](MCP.md) | 繁體中文

# Waffle MCP

透過 `waffle mcp`，AI 工具可以查看 App 的 HTTP 與 Socket 流量、編輯模擬規則、推送事件，也能在回應送回 App 前設斷點。

MCP 透過 REST 連到已啟動的背景服務。整合 MCP 無須更新 SDK。各項模擬功能仍需裝置端 SDK 支援。

## 使用範例

連接 MCP 用戶端後，可以要求 AI 查看或調整指定 App：

1. 「找出 `/orders` 最近 10 則狀態為 503 的 HTTP 訊息，再列出該次請求和回應。」
2. 「列出失敗的 HTTP 請求與回應內容。」
3. 「只有 query `page=2` 且 JSON body `limit=20` 時，才模擬 `/orders`。」
4. 「Socket.IO 的 `items:get` payload 為 `page=2` 時，回覆 `items:result`。」
5. 「暫停 `/checkout` 回應，查看命中的斷點，再把狀態碼改成 200 再放行。」

## 從目前的原始碼執行

先建置背景服務與介面，再啟動背景服務：

```bash
npm --prefix server/daemon install
npm --prefix server/ui install
npm --prefix server/ui run build
npm --prefix server/daemon run build
node server/daemon/bin/waffle.js start
```

保持背景服務執行，並讓 MCP 用戶端啟動另一個程序：

```json
{
  "mcpServers": {
    "waffle": {
      "command": "node",
      "args": ["/absolute/path/to/waffle/server/daemon/bin/waffle.js", "mcp"],
      "env": {
        "WAFFLE_PORT": "9091",
        "WAFFLE_APP_ID": "com.example.app"
      }
    }
  }
}
```

把範例中的路徑換成本機的絕對路徑，並填入 App ID。`env` 可以省略。

若用戶端不使用 `mcpServers` 格式，在它的 MCP 設定填入相同的指令、參數和環境變數即可。

也可以直接使用 npm 套件。已安裝時，填入 `"command": "waffle", "args": ["mcp"]`。若要透過 npx 執行，填入 `"command": "npx", "args": ["-y", "@dev-weiqi/waffle", "mcp"]`。

`waffle mcp` 不會代為啟動背景服務，標準輸出也只用來傳送 MCP 訊息。

若桌面 App 已啟動背景服務，將 `WAFFLE_PORT` 設為它使用的連接埠即可。

背景服務預設使用 9091。iOS 的 USB 連線預設在 9092 監聽，若兩者在同一台主機上執行，請避開已占用的連接埠。

## 環境變數

| 變數 | 設定程序 | 預設值 | 用途 |
| --- | --- | --- | --- |
| `WAFFLE_HOST` | MCP | `127.0.0.1` | 背景服務所在主機。 |
| `WAFFLE_PORT` | MCP | `PORT`，未設定則為 `9091` | 要連接的背景服務連接埠。 |
| `WAFFLE_APP_ID` | MCP | 未設定 | 優先選擇此 App 的已連線裝置，多裝置流量查詢也限於此 App。明確指定 `deviceId` 時以它為準。 |
| `PORT` | 背景服務 | `9091` | 監聽連接埠。 |
| `WAFFLE_BIND` | 背景服務 | `127.0.0.1` | 監聽介面。只有需要區域網路存取時才使用 `0.0.0.0`。 |
| `WAFFLE_REDACT_HEADERS` | 背景服務 | 內建名稱 | 額外要遮罩的標頭名稱，以逗號分隔。 |
| `WAFFLE_REDACT_BODY_FIELDS` | 背景服務 | 內建名稱 | 額外要遮罩的欄位名稱，以逗號分隔，也套用到 Socket payload。 |

遮罩變數要設在背景服務，例如：

```bash
WAFFLE_REDACT_BODY_FIELDS=sessionKey,otp WAFFLE_REDACT_HEADERS=X-My-Token node server/daemon/bin/waffle.js start
```

省略 `deviceId` 時，工具會先依 App ID 篩選裝置。如果只有一台已連線，就使用該裝置。如果仍無法選定裝置，流量查詢會涵蓋範圍內的裝置，寫入時則必須指定 `deviceId`。

下列操作適用於所有裝置。`get_state` 會列出背景服務上的所有裝置、規則與斷點，`clear_traffic` 則會清除所有裝置的流量，不受 App ID 限制。

## 工具

| 工具 | 用途 | 參數 |
| --- | --- | --- |
| `get_state` | 裝置、紀錄筆數、模擬規則、已啟用斷點與暫停中的回應。 | 無 |
| `list_traffic` | 讀取紀錄，遮罩已知敏感資料。 | `deviceId?`、`type?`（`http`、`socket`）、`method?`、`status?`、`urlContains?`、`bodyContains?`、`event?`、`connectionId?`、`limit?` |
| `get_entry` | 讀取同一 ID 的所有訊息，包括請求／回應、事件／ack。 | `id`、`deviceId?` |
| `create_mock` | 建立 HTTP 規則（預設）或 Socket 規則，回傳 `{deviceId, created: {id}}`。 | `deviceId?`、`type?`（`http`、`socket`），以及下方欄位 |
| `copy_mock_with_fields` | 複製 HTTP JSON Mock 並修改指定欄位，新副本停用且不共享。 | `id`、`replacements: [{path, value}]`、`deviceId?`、`name?` |
| `update_mock` | 修改規則，保留未指定欄位，回傳 `{deviceId, updated: {id}}`。 | `id`、`deviceId?`，以及下方欄位 |
| `delete_mock` | 依 ID 刪除規則。 | `id`、`deviceId?` |
| `push_event` | 模擬伺服器向 App 推送 Socket 事件。省略 `connectionId` 或設為 null，會廣播至該裝置的連線。 | `event`、`payload`、`deviceId?`、`connectionId?` |
| `clear_traffic` | 清除所有裝置的紀錄，清除 HTTP 或全部時，也會原樣放行暫停中的回應。 | `type?`（`http`、`socket`），省略表示全部 |
| `set_breakpoints` | 完整取代單一裝置的回應斷點規則，空陣列表示全部停用。 | `rules`、`deviceId?` |
| `resolve_breakpoint` | 放行並選擇性修改回應，或中止暫停中的請求。 | `id`、`action`（`resume`、`abort`）、`deviceId?`、`status?`、`headers?`、`body?` |

每筆 HTTP 請求與對應的回應分別記錄為兩則訊息，並共用同一個 ID。依方法、狀態碼或 URL 篩選時，工具會在同一台裝置上找出對應的請求與回應。

以 `limit` 指定最近傳回的訊息筆數。如需查詢完整的請求與回應，請使用 `get_entry`。

`bodyContains` 搜尋每則訊息的 HTTP 內容或 Socket 訊息內容。`event` 精確比對 Socket 事件名稱。

查詢結果會保留圖片的 `bodyBase64`、截斷標記、延遲時間、錯誤資訊和 Socket 標籤。大型圖片可能使回傳內容超過 MCP 用戶端的訊息大小限制。

### 模擬規則欄位

共用欄位為 `enabled`、`name`、`starred`、`delayMs`（以毫秒為單位，最小為 0）。`starred` 會將規則分享給相同 App ID 的裝置，修改或刪除也影響這些裝置。

新規則優先於同群組的既有規則，共享規則優先於裝置專屬規則。ID 與建立時間由工具產生。

HTTP 必填 `urlPattern`，比對不含 scheme、host、query 的請求路徑。整段 `{id}` 可比對一個非空路徑區段，需有 `http-path-templates` 能力。

選填欄位為 `method`（null 表示不限）、`status`（預設 200）、`headers`、`body`、`delayOnly`、`queryParams`（值為字串）、`bodyMatch`（以字串表示的 JSON 物件）。`delayOnly: true` 只延遲真實請求，不產生模擬回應。

以下 `create_mock` 範例要求兩個請求標頭都符合。

```json
{
  "urlPattern": "/users/{id}",
  "requestHeaders": {
    "Accept-Language": "zh-TW",
    "X-Version": "2"
  }
}
```

名稱不分大小寫，值精確比對，同名標頭有任一值符合即可。

`update_mock` 會取代整份標頭條件，傳入 `requestHeaders: {}` 即可清除。非空條件需要 `http-header-mocks` 能力。`headers` 仍用來設定回應標頭。

Socket 必須指定 `type: "socket"` 與 `event`。選填欄位為 `transport`（預設 `socketio`，或 `ktor-ws`）、`ackPayload`、`payloadMatch`（以字串表示的 JSON 物件）、`pushEvent`、`pushPayload`。

Socket.IO 的 ack／push payload 是 JSON 參數陣列。Ktor WS 使用原始文字訊框，`event` 比對送出內容的子字串，`ackPayload` 是回覆訊框。`pushEvent`／`pushPayload` 只適用於 Socket.IO 的事件回覆。

將 `bodyMatch`／`payloadMatch` 設為 null 或空字串即可移除條件。

Query、body、payload 條件分別需要 SDK 的 `http-query-mocks`、`http-body-mocks`、`socket-payload-mocks` 能力，背景服務不會將不支援的條件規則傳給舊 SDK。

內容與回覆支援 `${randomId}`、`${now}`、`${randomString(min~max)}`。參數無效時不會寫入規則。

修改模擬規則時，MCP 會先讀取完整規則集再寫回。同一個 MCP 程序會依序執行修改，請避免同時從 UI 或另一個 MCP 程序編輯，否則可能用舊快照覆蓋其他修改。

### 斷點

每條規則包含 `id`、`urlPattern`，以及選填的 `method`、`enabled`、`phase: "response"`。可從 `get_state.pausedHits` 取得暫停回應的 ID 與裝置。

斷點只適用於 SDK 支援的真實 HTTP 文字回應，不暫停模擬回應、SSE 串流、圖片或升級連線的回應。連線中斷時會放行暫停中的請求。

### 複製並修改 JSON 欄位

先從 `get_state` 取得既有 HTTP 規則 ID，再呼叫 `copy_mock_with_fields`：

```json
{
  "id": "source-rule-id",
  "replacements": [{ "path": "/data/commentCount", "value": 36 }],
  "name": "36 comments"
}
```

原規則的回應內容必須是有效的 JSON。用 JSON Pointer 指定要改的欄位，例如 `/items/0/name`。欄位名稱若含有 `/` 或 `~`，分別寫成 `~1` 或 `~0`。

* 一次可改 1 至 100 個路徑。路徑不能重複，也不能互為上下層。
* 只能替換現有欄位，且新值的 JSON 型別必須和原值相同。不能新增或刪除欄位，也不能替換根節點。
* 任一欄位無效，整份副本就不會寫入。原始 JSON 若含超出安全範圍的整數，也會拒絕複製，以免其他數值失真。
* 工具會檢查 JSON 結構與型別，但不檢查 App 的業務規則。重新序列化後，空白與鍵的順序可能改變。

成功時回傳 `{deviceId, sourceId, created: {id, enabled: false, starred: false}, changedPaths}`，只列出改過的路徑，不含欄位值。副本會沿用比對條件、狀態碼、標頭和延遲，原規則及其他裝置不受影響。

副本只屬於所選裝置，預設停用。檢查後可用 `update_mock` 啟用。

如果來源是共享規則，啟用副本後仍由共享規則優先比對。

複製時不會連到後端，也無須更新 SDK。僅延遲規則、Socket 規則、非 JSON 內容，以及無法解析為 JSON 的範本都不能使用此工具。

在網頁介面上，可按 **Copy** 複製規則，再編輯回應。

如需預覽，可對本機的 `POST /api/mock-body/replace-fields` 傳入 `{body, replacements}`。成功時回傳 `{body, changes: [{path, before, after}]}`，輸入無效則回傳 HTTP 400。

預覽不會儲存規則，修改前後的值也不會遮罩。

## 情境套組

* `save_scenario({name, appId, rules, id?})`：將套組存入背景服務的規則檔。若指定現有 ID，就更新該套組。規則欄位與 `create_mock` 相同，但不含 deviceId。
* `list_scenarios({appId?})`：列出套組名稱、規則數和必要參數，不含回應內容。
* `delete_scenario({id})`：刪除套組。先前套用到裝置的規則會保留。
* `apply_scenario({id, deviceId?, parameters})`：驗證整個套組，再一次將新規則加入裝置。裝置必須已連線，且 appId 與套組相同。原有規則和共享規則的優先順序不受影響。

例如，將路徑設為 `/characters/{{characterId}}/comments`，回應設為 `{"commentCount":"{{count}}","comments":[]}`。套用時傳入 `parameters: {"characterId":"194","count":0}`，產生的路徑會是 `/characters/194/comments`，而 `commentCount` 會是數字 0。

套用時必須提供所有必要參數，且不得包含額外參數。JSON 字串若只含 `{{parameter}}`，會直接使用傳入的 JSON 純量值。若參數只是字串的一部分，結果仍是字串，特殊字元會自動跳脫。

路徑參數限單一非空區段，只接受英文字母、數字、底線、點、波浪號和連字號。SDK 的 `${randomId}` 等預留位置仍可照常使用。

套用成功會回傳 `{deviceId, scenarioId, ruleIds, status: "sent"}`。`sent` 表示已送出，SDK 是否就緒要另外確認。

每次套用都會建立新規則，可在現有介面查看，清理時使用回傳的 ruleIds。這些操作不必更新 SDK。

## 驗證工作階段

用 `start_run({deviceId?, name?, scenarioId?, parameters?})` 開始一次驗證，也可以在同一次操作套用情境。工具回傳 `{run, status: "sent"}`，背景服務重啟後仍保有這次驗證的紀錄。

用 `create_mock({runId, ...fields})` 為這次驗證新增規則。工作階段會指定裝置，新增的規則只屬於該裝置。

`list_runs({deviceId?})` 會依 MCP 的 appId 設定，列出進行中與已結束的驗證。

驗證結束時呼叫 `end_run({runId})`。工具只依 ID 移除本次建立的規則，會保留流量與其他規則，可重複呼叫。若其中一條規則已改為共享，必須先取消共享才能清理。

裝置離線時，工具會先更新背景服務儲存的規則，回傳 `cleanup-pending-device`。裝置在線時則回傳 `cleanup-sent`，表示清理指令已送出，仍須等 SDK 確認。

工作階段不會自動到期，即使驗證失敗也要主動結束。管理工作階段和清理規則都不必更新 SDK。

## 裝置就緒與命中

`get_run_status({runId, waitMs?})` 回傳 `supported`、`connected`、`ready`、`revision`、`acknowledged`、`omittedRuleIds`，以及近期命中本次規則的紀錄（`hits`）。

SDK 有回報時，每筆命中會附上 `entryId`，也就是選中規則的請求或 Socket 事件 ID，可傳給 `get_entry` 查詢。命中未附 ID 時，請改用 `list_traffic` 查詢該筆流量。

`waitMs` 可設為 0 至 30000 毫秒，只用來等裝置就緒。裝置離線或不支援時會提早返回。

若要確認操作是否命中規則，請在操作 App 後再查一次。

`ready` 需要 SDK 支援 `mock-observability`。驗證期間，必須送出本次的所有規則，且 SDK 已確認這次同步，才算就緒。

驗證結束後，`ready` 則表示 SDK 已確認移除規則。

命中紀錄用來識別 SDK 選取的規則，僅保留最近的紀錄。共享規則可能優先命中，回應是否完成及介面是否正確顯示，仍須分別驗證。

MCP 等待期間，App 仍可正常發出網路請求。

### 依次回覆

使用 `create_mock` 或 `update_mock` 設定 `sequence`。以下為欄位值範例。

```json
{
  "steps": [
    {
      "status": 503,
      "body": "retry"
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

每步支援 status、headers、body、delayMs。

序列執行至最後一步後，`last` 會重複最後一步，`loop` 會從頭開始，`stop` 會讓後續命中的請求失敗，不會連到真實伺服器。

要重新開始，請用新的 `resetToken` 更新整個序列。要恢復固定回應，將 `sequence` 設為 null 即可。

裝置必須支援 `http-sequences`。用 `get_run_status` 確認裝置是否就緒，並以 `hits[].stepIndex` 查詢分配給請求的步驟編號（從 0 起算）。規則命中時，回應可能尚未完成，背景請求也會占用步驟。

若要複製規則並修改個別 JSON 欄位，來源必須是固定回應。

### 定時 SSE 串流

使用 `create_mock` 或 `update_mock` 設定 `sse`。以下為欄位值範例。

```json
{
  "events": [
    {
      "data": "first",
      "delayMs": 100
    },
    {
      "event": "done",
      "data": "second",
      "delayMs": 500
    }
  ],
  "ending": "close"
}
```

事件支援 data、event、id、retry、delayMs。

狀態碼必須是 200，裝置也必須支援 `http-sse-mocks`。SSE 不能和 `sequence` 或 `delayOnly` 同時使用，切換前請先將原本的模式設為 null。

`data` 可填純文字或序列化後的 JSON，無須加上 SSE 的 `data:` 前綴。在 JSON 格式的事件內容或序列步驟的 body 中使用情境參數時，特殊字元會自動跳脫。

每次命中都會從第一筆事件開始。最後一筆送出後，`close` 會正常結束串流，`open` 會保持連線直到呼叫端取消或逾時，`disconnect` 則會讓後續讀取失敗，尚未讀取的緩衝資料可能遺失。用戶端若自動重連，可能會再開一條串流。

`get_run_status` 可用來確認規則已同步或已命中。定時串流的 body 一律記為 null。各事件的接收時間須由 App 在讀取串流時記錄，介面呈現結果則須另行驗證。

## 等待命中與匯出驗證摘要

`wait_for_hits({runId, ruleIds, minHits?, timeoutMs?, sinceTimestamp?, stepIndex?, includeEntries?})` 只接受本次驗證建立的規則。裝置確認收到目前的規則，且每條指定規則都累積至少 `minHits` 次命中（預設 1 次），才算符合條件。

* 預設從本次驗證開始計數。若需限定特定操作之後的命中紀錄，請在操作前取得時間戳記，並傳入 `sinceTimestamp`。符合規則的背景請求也會計入。
* `stepIndex` 可限定序列中的某一步，第一步為 0。
* 預設等待 10 秒，最長 30 秒。將 `timeoutMs` 設為 0 只會查詢一次。

結果包含 `matched`、`reason`、每條規則的 `observedHits`、首次與最後命中的時間，以及紀錄是否完整。`reason` 可能是 `matched`、`timeout`、`ended`、`disconnected` 或 `unsupported`。

每條規則另外列出 `entryIds`，也就是計入命中的請求或 Socket 事件 ID。將 ID 傳給 `get_entry` 即可讀取該筆流量。未附 ID 的命中仍會計入 `observedHits`，但不會出現在清單中，請改用 `list_traffic` 查詢該筆流量。

將 `includeEntries` 設為 `true`，結果會多出 `entries`，內容是每條規則最近五筆流量的遮罩後訊息，格式為 `{entryId, ruleId, complete, messages}`。

此時符合條件後，只要清單中還有 HTTP 請求尚未收到回應，工具就會繼續等待，直到逾時為止。等待期間若逾時、裝置離線或驗證結束，結果仍是 `matched`，尚未收到回應的流量會標示 `complete: false`。`complete` 表示 SDK 已擷取回應，不代表 App 已處理回應。

流量已不在紀錄中時（例如執行過 `clear_traffic`），`messages` 為空且 `complete` 為 `false`，工具不會等待這筆流量。

Socket 事件在擷取後即視為完成。模擬的 ack、回覆訊息或推送事件會以另一個 ID 記錄，不包含在這筆流量中，請用 `list_traffic` 查詢。

若規則不存在或不屬於本次驗證，工具會回傳錯誤。查詢不會修改規則或流量。

要保存結果，請在背景服務關閉前呼叫 `export_run_summary({runId})`。工具回傳 `{summary, markdown}`，由呼叫端自行存成 JSON 或 Markdown 檔。

摘要包含本次規則的 ID、同步與連線狀態，以及仍保留的命中次數、時間與流量 ID，不含規則的 body、headers 或流量內容。

驗證結束後，`ready` 表示 SDK 已確認清除規則。

兩個工具共用記憶體中的命中紀錄。所有裝置合計只保留最近 1000 筆，背景服務重新啟動時會清空紀錄。`historyTruncated` 表示這次啟動後曾淘汰舊紀錄，`runPredatesEvidence` 表示驗證開始時間早於背景服務本次啟動時間。

紀錄不完整時，命中次數為 0 並不能排除先前曾命中的可能。即使命中，也要另外確認回應是否完成、App 是否讀到 SSE 事件，以及畫面是否正確。

命中次數只需要 SDK 既有的 `mock-observability` 支援。流量 ID 另外需要 SDK 在 `mock-hit` 回報 `entryId`。

## 安全性

MCP 讀取 HTTP 內容、Socket 訊息與 ack、查詢背景服務狀態，或透過 `wait_for_hits` 取得 `entries` 時，背景服務會遮罩已知的敏感標頭、JSON 欄位、URL 查詢參數，以及符合 JWT、Bearer／Basic 或 PEM 格式的字串。

遮罩只會影響讀取結果。已儲存的流量和網頁介面的 WebSocket 仍保留原始內容。MCP 一律讀取遮罩後的資料。

本機除錯時，可透過 REST 的 `/api/entries?redact=0` 明確要求原始資料。

純文字機密、圖片內容和名稱不在清單裡的欄位仍可能出現在結果中。若專案有自己的敏感欄位，請在背景服務設定 `WAFFLE_REDACT_HEADERS` 和 `WAFFLE_REDACT_BODY_FIELDS`。

背景服務沒有身分驗證機制。請維持預設設定，只接受本機連線。若需要開放給其他裝置，請在可信任的網路上使用。

參考 [傳輸協定](../../PROTOCOL.zh-TW.md) 與 [使用指南](../../docs/GUIDE.zh-TW.md)。
