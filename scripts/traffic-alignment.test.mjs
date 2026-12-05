// Run against a running Waffle UI with Chrome. The page receives only synthetic traffic.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join } from 'node:path'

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
    for (const tab of ['Socket', 'Timeline']) {
      await page.locator('nav.tabs').getByRole('button', { name: new RegExp('^' + tab) }).click()
      const table = page.locator('table.grid:visible')
      const header = table.getByTitle('Filter by ' + (tab === 'Socket' ? 'Event' : 'Activity'))
      const left = await header.evaluate(el => {
        const text = document.createRange()
        text.selectNodeContents(el.firstChild)
        return text.getBoundingClientRect().left
      })
      assert.deepEqual(await table.locator('th').evaluateAll(cells => [...cells.slice(0, 3), cells.at(-1)].map(c => c.offsetLeft)), apiColumns)
      if (tab === 'Socket') {
        assert.deepEqual(await table.locator('th').allTextContents(), ['Time', 'Direction', 'Event', 'Size'])
        assert.deepEqual((await table.locator('tbody td:last-child').allTextContents()).sort(), ['0 B', '6 B'])
      }
      assert.deepEqual(await table.locator('.ack-label').allTextContents(), ['Ack'])
      const longEvent = table.getByText('character:interaction:increment', { exact: true })
      const fits = await longEvent.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)
      assert(fits, tab + ' clips a long event at ' + width + 'px')
      await header.click()
      assert.equal(await header.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)')
      await header.click()
      const endpoints = await table.locator('td').filter({ hasText: connection }).allTextContents()
      assert.deepEqual(endpoints, [])
      if (tab === 'Timeline') {
        const eventCells = table.locator('tbody tr').filter({ hasText: 'CONNECT' }).locator('td')
        assert.deepEqual((await eventCells.allTextContents()).slice(3), ['-', '-', '0 B'])
        const request = table.locator('tbody tr').filter({ hasText: 'GET' })
        assert.equal(await request.locator('.traffic-result').innerText(), '200')
        assert.equal(await request.locator('.traffic-name').innerText(), '/api/messages')
      }
      const rows = await table.locator('.traffic-verb').evaluateAll(nodes => nodes.map(el => {
        const word = el.querySelector('.verb-text')
        const range = document.createRange()
        range.selectNodeContents(word)
        const text = range.getBoundingClientRect()
        const icon = el.querySelector('svg')
        return { badgeLeft: el.getBoundingClientRect().left, word: word.textContent, textLeft: text.left, fits: text.width <= word.clientWidth + 0.5,
          size: getComputedStyle(word).fontSize, arrow: icon?.querySelector('use').getAttribute('href'),
          iconLeft: icon?.getBoundingClientRect().left, iconRight: icon?.getBoundingClientRect().right }
      }))
      assert.deepEqual(rows.map(r => r.word).sort(), tab === 'Socket' ? ['IN', 'OUT'] : ['GET', 'IN', 'OUT'])
      for (const row of rows) {
        assert.equal(row.size, '12px')
        assert(row.fits, row.word + ' is clipped')
        if (tab === 'Timeline') assert.equal(row.badgeLeft, left)
        if (row.word !== 'GET') {
          assert.equal(row.arrow, row.word === 'IN' ? '#arrow-down-to-line' : '#arrow-up-from-line')
          assert(row.iconRight < row.textLeft)
        }
      }
      if (process.env.WAFFLE_SCREENSHOTS) {
        await table.screenshot({ path: join(process.env.WAFFLE_SCREENSHOTS, tab + '-' + width + '.png') })
      }
    }
  }
  let cleared = false
  await page.route('**/api/entries', route => {
    assert.equal(route.request().method(), 'DELETE')
    cleared = true
    return route.fulfill({ json: { ok: true } })
  })
  const response = page.waitForResponse(res => new URL(res.url()).pathname === '/api/entries')
  await page.getByRole('button', { name: 'Clear All', exact: true }).click()
  await response
  assert(cleared)
} finally {
  await browser.close()
}
