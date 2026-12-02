English | [繁體中文](PROTOCOL.zh-TW.md)

# Waffle Wire Protocol v1

Each WebSocket text frame contains one JSON object with a `type` field. The daemon serves these routes on port 9091 by default:

| Path        | Purpose |
|-------------|---------|
| `/device`   | SDK (device side) connects here |
| `/ui`       | Web UI connects here (read-only stream) |
| `/api/*`    | REST for UI actions (mock rules, push event, clear) |
| `/test/*`   | test HTTP endpoints for the sample app |
| `/test/ws`  | plain WebSocket echo for testing |
| `/socket.io`| test socket.io server |
| `/`         | UI static files |

**USB (physical iOS device).** usbmuxd can only connect *into* a device port, so roles
flip: the SDK listens on `127.0.0.1:9092` (`WAFFLE_USB_PORT`, both sides) and the daemon
dials it and performs the WebSocket client handshake (`GET /device`). After that the protocol
is identical. The SDK serves one session at a time; while an outbound `/device` session is
live, USB dial-ins are closed and the daemon retries on its next 5 s poll.

Timestamps are epoch millis. Bodies are strings; binary bodies are `null`. Bodies over
**1 MB** are truncated and flagged `bodyTruncated: true`.

## Device → Daemon

The SDK sends another `hello` on the same connection when a plugin registers new capabilities. Each `hello` carries the full capability list. The daemon updates the device and resends its supported mock rules.

### `hello`

The device sends this message when it connects.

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

The request and response are separate messages with the same ID.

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

On transport failure, `status` is 0 and `error` contains the error message.

The optional `delayedMs` records latency added by a delay-only rule to a real request.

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

The transport is `socketio` or `ktor-ws`. The status is `connected` or `disconnected`.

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

Direction is `out` for client sends and `in` for incoming events. Ktor WebSocket frames use the event name `message`.

An app can supply a display label through its socket listener. The UI displays `event(label)`. Matching and injection still use the original `event`.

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

An acknowledgment carries the ID of the outgoing event.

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

Only non-streaming text responses can pause. The app waits until the daemon resolves the hit. Method and URL identify the request. The response status, headers, and body can be edited.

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

## Daemon → Device

### `mock-rules`

On connection and after each change, the daemon replaces the device’s full rule set.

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

#### HTTP matching

Match the raw request path without its scheme, host, query, or fragment. A null method matches any method. An empty pattern matches nothing.

A whole `{name}` segment matches one nonempty encoded segment. Names must match `[A-Za-z_][A-Za-z0-9_]*`. Other segments are literal. Templates require `http-path-templates`.

* `requestHeaders`: every specified header must be present at interception. Names ignore case. Values must match exactly, with any matching value sufficient for repeated headers. An empty map imposes no condition. Nonempty conditions require `http-header-mocks`. Response headers are separate.
* `queryParams`: compare every specified key and value as case-sensitive strings after percent decoding. A plus sign decodes to a space. Extra parameters are ignored. For a repeated key, any matching value is sufficient. An empty value matches `?key` and `?key=`, but the key must exist. Requires `http-query-mocks` for nonempty conditions.
* `bodyMatch`: a string containing a JSON object. Only complete, safely readable JSON bodies within the capture limit can match. Missing, truncated, binary, and non-replayable bodies cannot satisfy a nonempty condition. Requires `http-body-mocks`.

All specified conditions must match. Conditional rules take priority over path-only rules regardless of list position. Within each group, the first matching rule wins. If no rule matches, the real request proceeds.

#### Socket matching

* `socketio`: a matched emit stays local. The SDK calls the ack with the JSON argument array in `ackPayload`.

  A nonblank `pushEvent` instead delivers a separate incoming event after `delayMs`, using `pushPayload` as its argument array with placeholders expanded. In this mode the SDK ignores `ackPayload` and sends no ack.
* `ktor-ws`: match `event` as a substring of the outgoing text frame. Suppress the matched frame and inject `ackPayload` as an incoming frame. The SDK ignores `pushEvent` and `pushPayload`.

The optional `payloadMatch` is a JSON object encoded as a string and requires `socket-payload-mocks`. Socket.IO only compares the first emitted argument, excluding ack callbacks. WebSocket also checks the outgoing JSON text frame after the event substring matches. Invalid or non-object payloads can use only fallback rules.

#### JSON conditions and synchronization

For `bodyMatch` and `payloadMatch`, objects match recursively on specified fields only. Arrays must match exactly, including objects inside arrays. JSON types are significant. Numbers compare numerically (`2` equals `2.0`), and a missing field differs from null.

An absent, null, blank, or empty-object condition imposes no content constraint. Invalid conditions never match.

For Socket rules, conditional matches take priority over fallbacks, with the first match winning in each group.

The SDK advertises capabilities in `hello.capabilities`. The daemon omits the entire rule if any required capability is missing, so older SDKs cannot accidentally apply an unconstrained match. Invalid drafts remain available for storage and export but never sync.

At match time the SDK expands `${randomId}`, `${now}` (ISO-8601 UTC), and `${randomString(min~max)}` in `body` and `ackPayload`. The string length is chosen between the supplied integer bounds, inclusive.

The daemon stores starred rules by app ID, orders them before device rules, and strips `starred` before sending. It passes `name` and `createdAt` through. The SDK ignores both.

### `push-event`

Inject an incoming event. A null `connectionId` broadcasts to all connections on the device.

```json
{
  "type": "push-event",
  "connectionId": null,
  "event": "chat:new",
  "payload": "{\"msg\":\"hi\"}"
}
```

### `breakpoint-rules`

Replace all armed rules for the device. Breakpoints match an exact path. A null method matches any HTTP method.

The SDK pauses a matching response before the app reads it, and only while connected. If the daemon disconnects, the SDK resumes all paused calls unchanged.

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

Use the hit ID to resolve a paused response. With `resume`, the SDK applies each non-null edit before passing the response to the app. With `abort`, the call fails.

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

## Daemon ↔ UI

### WebSocket `/ui`

On connection, the daemon sends an `init` snapshot. Each device entry includes the fields from `hello` and its current `connected` status.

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

Each traffic entry contains `deviceId` and `message`. The two rule maps use device IDs as keys. Each paused response contains `deviceId` and the original `breakpoint-hit` message in `hit`.

After the snapshot, the UI receives individual messages. The `/ui` stream carries unredacted data.

| `type` | Fields | Meaning |
| --- | --- | --- |
| `server-info` | `dev` | Build mode |
| `event` | `deviceId`, `message` | Captured traffic |
| `device-status` | `deviceId`, `connected` | Connection status. A connection announcement also includes `info`. |
| `device-deleted` | `deviceId` | Remove the device |
| `mocks-changed` | `deviceId`, `mocks` | Updated HTTP and Socket rules |
| `entries-cleared` | None | All traffic cleared |
| `http-entries-cleared` | None | HTTP traffic cleared |
| `socket-entries-cleared` | None | Socket traffic cleared |
| `breakpoints-changed` | `deviceId`, `rules` | Updated breakpoint rules |
| `breakpoint-hit` | `deviceId`, `hit` | Paused response |
| `breakpoint-resolved` | `deviceId`, `id` | Response resumed or aborted |
| `breakpoints-released` | `deviceId` | Device disconnected and paused calls resumed |

### REST queries

#### `GET /api/entries`

Returns a read-only snapshot. The `entries` array contains one `deviceId` and `message` per entry.

| Optional parameters | Behavior |
| --- | --- |
| `deviceId`, `appId`, `id`, `type` | Filter by device, app, message ID, or traffic type (`http` or `socket`). |
| `method`, `status`, `urlContains` | Match HTTP requests and their responses within the same device. |
| `event`, `connectionId` | Filter Socket events and their acknowledgments by event name or connection. |
| `bodyContains` | Search the body, payload, or params of each message. |
| `limit` | Return the last N messages after filtering. |

Known secrets in headers, bodies, payloads, params, and URLs are masked by default. Set `redact=0` to request raw data.

#### `GET /api/state`

Returns `devices`, `entryCount`, `mocksByDevice`, `breakpointsByDevice`, and `pausedHits`. The `pausedHits` entries have the same shape as in the WebSocket snapshot.

State is unredacted by default. MCP uses `redact=1` to mask known secrets.

### Rules and events

| Endpoint | JSON body fields | Effect |
| --- | --- | --- |
| `PUT /api/mocks` | `deviceId`, `http`, `socket` | Replace all mock rules for the device. |
| `POST /api/push-event` | `deviceId`, `connectionId`, `event`, `payload` | Push an event. Use a null connection ID to broadcast to the device. |
| `PUT /api/breakpoints` | `deviceId`, `rules` | Replace the device’s breakpoint rules. |
| `POST /api/breakpoints/resolve` | `deviceId`, `id`, `action` | Resume or abort a paused response. |

Rules with `starred: true` are stored by `appId` and shared with all devices running that app, including devices that connect later.

To resolve a breakpoint, use the hit ID and set `action` to `resume` or `abort`. When resuming, optionally supply `status`, `headers`, or `body` to edit the response.

### Clear traffic or remove devices

| Endpoint | Effect |
| --- | --- |
| `DELETE /api/entries` | Clear all traffic and resume paused responses unchanged. |
| `DELETE /api/entries/http` | Clear HTTP records and resume paused responses unchanged. |
| `DELETE /api/entries/socket` | Clear Socket events and acknowledgments. |
| `DELETE /api/devices/offline` | Remove offline devices and their device-specific mocks. |
| `DELETE /api/devices/<deviceId>` | Remove a device and disconnect it if online. |

## MCP

`waffle mcp` exposes the daemon through stdio. It uses the REST routes above;
there are no additional device messages or SDK changes for MCP. Tools cover traffic reads,
HTTP and Socket mocks, push events, and response breakpoints.

See [MCP setup and tool schemas](server/daemon/MCP.md).

MCP never requests raw
traffic; state reads use `redact=1`. Custom redaction fields are configured on the
daemon, not the MCP process. Redaction covers known fields and formats. Arbitrary secrets and image content may remain.

## Mock synchronization evidence

An SDK advertising `mock-observability` accepts optional `revision` on `mock-rules`.

After installing the full rule set, the SDK acknowledges the revision.

```json
{
  "type": "mock-rules-applied",
  "revision": "..."
}
```

When a rule matches, the SDK reports the rule ID and revision.

```json
{
  "type": "mock-hit",
  "ruleId": "...",
  "revision": "...",
  "timestamp": 0,
  "entryId": "<uuid>"
}
```

`entryId` is optional and may be null. It is the ID of the `http-request` or `socket-event` that selected the rule. The daemon counts a hit without a usable `entryId` (a string of 1 to 64 characters) and records no ID for it.

A hit means rule selection, not successful response completion or UI verification.
These are daemon control messages, not traffic rows.

The daemon accepts only the current
WebSocket session and current synchronization revision; a reconnect or a send with
changed rules invalidates prior ACKs.

Sending identical rules again on the same session keeps the revision. This happens when
the SDK repeats `hello` after a plugin registers a capability, and it keeps hits already
in flight from being dropped.

A registered capability can also unlock a rule and change the revision. A hit that carries
one of the session's eight preceding revisions still counts when the rule it selected has
the same content in the current revision. A hit on a rule edited since then is dropped.

At most 1000 recent hits are retained in memory, not across daemon
restarts. Old SDKs ignore revision and are explicitly reported as unsupported.

### Sequential HTTP responses

`HttpMockRule.sequence` is optional. Example value:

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

Steps default to status 200, empty headers/body and delay 0. Require 1 to 100 steps; delay is 0 to 300000 ms. Mutually exclusive with `delayOnly`.

Only devices advertising `http-sequences` receive these rules.

Matching reserves one step atomically before delay. Unmatched requests consume nothing.

`last` repeats the final step, `loop` starts again, `stop` fails further matching calls without contacting the real server.

Rule sync/reconnect preserves in-process progress. Changing sequence contents or `resetToken`, deleting the rule, or restarting the app resets it. Concurrent requests consume steps in match order, not completion order.

`mock-hit.stepIndex` is an optional zero-based reserved step index, not completion evidence. `GET /api/mock-progress?deviceId=...&ruleId=...` returns support, connectivity, synchronization status and recent hits.

### Timed SSE mock responses

`HttpMockRule.sse` is optional. Example value:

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

Requires `http-sse-mocks`, status 200, and no sequence or delayOnly. Unsupported devices omit the entire rule.

`events` contains 1 to 1000 events; data defaults to empty text, delayMs to 0, other event fields are optional. Data is at most 524288 characters per event. Event names and IDs cannot contain CR, LF or NUL and are at most 1024 characters. Delay/retry must be integers from 0 to 300000 ms.

Each matching request owns a fresh stream. Rule delayMs delays headers; event delayMs is a minimum wait after the preceding frame (first event: after headers). Backpressure and scheduling may extend intervals.

Data newlines become separate `data:` lines; a blank line ends each frame. Retry is a client reconnect hint, not an event delay. Placeholders expand when emitting each event.

`close` ends normally, `open` waits for caller cancellation/timeout after the final event, `disconnect` fails reading after emitting the final frame; client buffers may discard unread bytes.

SDKs force text/event-stream UTF-8 and remove Content-Length/Transfer-Encoding.

Mock responses report headers and null body; matching evidence does not claim all events were consumed.

Native caller cancellation closes the mock stream. Client retry/reconnect policies still apply and may open another fresh stream.

Ktor uses its existing SSE response adapter for SSEClientContent and a ByteReadChannel for raw readers. Unknown engine response adapters remain untouched.

OkHttp emits from a cancellable, timeout-aware response source. Existing real streams are unchanged.

### Native Swift verification support

The Swift SDK on the `ios` branch uses the same `revision`, `mock-rules-applied`, and `mock-hit` fields and messages. A hit can include a zero-based `stepIndex`.

HTTP rules support `sequence` and `sse`. Both SDKs use the same capability negotiation and omit unsupported rules without introducing platform-specific messages.
