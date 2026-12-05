// Run against a running Waffle UI with Chrome. The page receives only synthetic traffic.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(new URL('../server/daemon/package.json', import.meta.url))
const { chromium } = require('playwright-core')
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage()
  const deviceId = 'layout-test'
  const connection = 'wss://example.test/socket.io/?EIO=4&transport=websocket'
  const entries = [
    { type: 'http-request', id: 'request', method: 'GET', url: 'https://example.test/api/messages?limit=20', timestamp: 1 },
    { type: 'http-response', id: 'request', status: 200, durationMs: 34 },
    { type: 'socket-status', connectionId: 'chat', url: connection, transport: 'socketio', status: 'connected' },
    ...['in', 'out'].map((direction, i) => ({
      type: 'socket-event', connectionId: 'chat', id: direction, transport: 'socketio',
      direction, payload: i ? '你好' : '', event: i ? 'character:interaction:increment' : 'CONNECT', timestamp: 2 + i,
    })),
    { type: 'socket-ack', id: 'out', payload: null, timestamp: 4 },
  ]
  await page.routeWebSocket('**/ui', ws => ws.send(JSON.stringify({
    type: 'init', devices: [{ deviceId, deviceName: 'Sample', appId: 'sample', connected: true }],
    entries: entries.map(message => ({ deviceId, message })),
  })))
  await page.goto(process.env.WAFFLE_UI_URL || 'http://localhost:9091')
  await page.locator('nav.tabs').getByRole('button', { name: /^API/ }).click()
  assert.equal(await page.locator('.url-cell:visible').innerText(), 'example.test/api/messages')
  for (const width of [610, 820, 1200]) {
    await page.setViewportSize({ width, height: 680 })
    await page.locator('nav.tabs').getByRole('button', { name: /^API/ }).click()
    const apiColumns = await page.locator('table.http-grid:visible th').evaluateAll(cells =>
      [...cells.slice(0, 3), cells.at(-1)].map(cell => cell.offsetLeft))
    await page.locator('nav.tabs').getByRole('button', { name: /^Socket/ }).click()
    const table = page.locator('table.grid:visible')
    const header = table.getByTitle('Filter by Event')
    assert.deepEqual(await table.locator('th').allTextContents(), ['Time', 'Direction', 'Event', 'Size'])
    assert.deepEqual(await table.locator('th').evaluateAll(cells =>
      [...cells.slice(0, 3), cells.at(-1)].map(cell => cell.offsetLeft)), apiColumns)
    assert.deepEqual((await table.locator('tbody td:last-child').allTextContents()).sort(), ['0 B', '6 B'])
    assert.deepEqual(await table.locator('.ack-label').allTextContents(), ['Ack'])
    const longEvent = table.getByText('character:interaction:increment', { exact: true })
    const fits = await longEvent.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)
    assert(fits, 'Socket clips a long event at ' + width + 'px')
    await header.click()
    assert.equal(await header.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)')
    await header.click()
    const endpoints = await table.locator('td').filter({ hasText: connection }).allTextContents()
    assert.deepEqual(endpoints, [])
  }
} finally {
  await browser.close()
}
