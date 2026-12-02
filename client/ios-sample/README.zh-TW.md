[English](README.md) | 繁體中文

# iOS 範例

此範例使用儲存庫內的 Swift 套件，可驗證原生 HTTP、Socket.IO 與 WebSocket 的流量擷取與模擬回應。

先從儲存庫根目錄啟動已建置的背景服務：

```sh
npm --prefix server/daemon start
```

使用實機時，以 `WAFFLE_BIND=0.0.0.0` 啟動背景服務，並在 Xcode scheme 中將 `WAFFLE_HOST` 設為 Mac 的區域網路 IP。

開啟 `client/ios-sample/WaffleIOSSample.xcodeproj`，選擇要執行的模擬器或實機，再啟動 App。

請求由操作按鈕觸發。僅啟動 App 不會消耗模擬序列的步驟。

操作區沿用 Android 範例的四欄配置，可獨立捲動。Activity 紀錄固定於底部，介面配色依循系統設定。

**Clear** 僅清除範例 App 的紀錄。

| 群組 | 操作 |
| --- | --- |
| HTTP | GET、POST、錯誤、圖片、外部 API，以及透過 `URLSession.AsyncBytes` 讀取 SSE |
| Socket.IO | Connect、Send、ACK、Req/Res、Disconnect |
| 原生 WebSocket | Connect、Send、ACK、Disconnect |

整合到自己的 App 時，請依 [原生 iOS 整合指南](../ios/README.zh-TW.md) 設定套件與 Xcode 建置組態。
