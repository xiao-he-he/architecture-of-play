import { chromium } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const url = process.argv[2] || 'https://xiao-he-he.github.io/architecture-of-play/'
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || 'C:/Users/32797/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe',
  ...(process.env.REVIEW_PROXY ? { proxy: { server: process.env.REVIEW_PROXY } } : {}),
})
const owner = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: 'light' })
const visitor = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light' })
const writer = await owner.newPage()
const reader = await visitor.newPage()
const errors = []
const writes = []
let api = ''
let saved
for (const page of [writer, reader]) page.on('pageerror', error => errors.push(error.message))
writer.on('request', request => {
  if (request.url().includes('/v1/')) {
    api = request.url().split('/v1/')[0]
    if (request.method() === 'PUT') writes.push(request.url())
  }
})
const comment = `功能验证 ${crypto.randomUUID()}：此条临时记录会在验证后撤回。`
const findRemote = () => reader.locator('.reading-note-entry').filter({ hasText: comment })
const refreshRemote = async () => {
  await reader.getByRole('tab', { name: /本地阅读笔记/ }).click()
  await reader.getByRole('tab', { name: '共享阅读笔记', exact: true }).click()
  await reader.locator('#notes-panel[aria-busy="false"]').waitFor()
}
try {
  await writer.goto(`${url}#/read/chapter-01`)
  await writer.locator('.book-prose').waitFor()
  await writer.evaluate(() => document.fonts.ready)
  await writer.locator('.book-prose > p').first().evaluate(el => {
    el.scrollIntoView({ block: 'center' })
    const first = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode()
    const range = document.createRange()
    range.setStart(first, 0)
    range.setEnd(first, Math.min(45, first.textContent.length))
    window.getSelection().removeAllRanges()
    window.getSelection().addRange(range)
    document.dispatchEvent(new Event('selectionchange'))
  })
  await writer.getByRole('button', { name: '加入阅读笔记', exact: true }).click()
  await writer.getByLabel('我的批注（选填）').fill(comment)
  await writer.getByRole('button', { name: '保存到本地笔记', exact: true }).click()
  await writer.getByRole('status').filter({ hasText: '已保存到本地' }).waitFor()
  saved = await writer.evaluate(() => JSON.parse(localStorage.getItem('aop-reading-notes-v1'))[0])
  assert.equal(writes.length, 0, 'Local saves must not upload')
  await writer.getByRole('button', { name: '分享', exact: true }).click()
  assert.equal(await writer.getByRole('radio', { name: '匿名', exact: true }).isChecked(), true)
  await writer.getByRole('button', { name: '确认公开分享', exact: true }).click()
  await writer.getByRole('button', { name: '已共享 · 修改署名', exact: true }).waitFor()
  saved = await writer.evaluate(() => JSON.parse(localStorage.getItem('aop-reading-notes-v1'))[0])
  await reader.goto(`${url}#/read/chapter-01`)
  await reader.getByRole('button', { name: '阅读笔记', exact: true }).click()
  await reader.getByRole('tab', { name: '共享阅读笔记', exact: true }).click()
  await findRemote().waitFor()
  assert.match(await findRemote().innerText(), /匿名读者/)
  assert.equal(await reader.evaluate(() => localStorage.getItem('aop-reading-notes-v1')), null)
  const denied = await owner.request.delete(`${api}/v1/notes/${saved.id}`, {
    headers: { Origin: new URL(url).origin, Authorization: `Bearer ${'0'.repeat(64)}` },
  })
  assert.equal(denied.status(), 403)
  await writer.getByRole('button', { name: '已共享 · 修改署名', exact: true }).click()
  await writer.getByRole('radio', { name: '填写名字', exact: true }).check()
  await writer.getByLabel('你的名字', { exact: true }).fill('网站功能检查')
  await writer.getByRole('button', { name: '确认公开分享', exact: true }).click()
  await writer.getByRole('button', { name: '已共享 · 修改署名', exact: true }).waitFor()
  await refreshRemote()
  assert.equal(await findRemote().count(), 1, 'Republishing must reuse the same public note')
  assert.match(await findRemote().innerText(), /网站功能检查/)
  await mkdir('tmp/review', { recursive: true })
  await reader.screenshot({ path: 'tmp/review/shared-notes-production-mobile.png' })
  await writer.getByRole('button', { name: '撤回共享', exact: true }).click()
  await writer.getByRole('button', { name: '确认撤回', exact: true }).click()
  await writer.getByRole('status').filter({ hasText: '已撤回共享' }).waitFor()
  await refreshRemote()
  assert.equal(await findRemote().count(), 0)
  assert.equal(await writer.locator('.reading-note-entry').count(), 1, 'Withdrawal must keep the local original')
  const report = {
    url, api, verifiedAt: new Date().toISOString(),
    localSaveDoesNotUpload: true, independentVisitorRead: true,
    anonymousShare: true, namedShare: true, idempotentUpdate: true,
    unauthorizedWithdrawalDenied: true, withdrawalVerified: true, localOriginalPreserved: true,
    mobileOverflow: await reader.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    errors,
  }
  assert.equal(report.mobileOverflow, false)
  assert.deepEqual(errors, [])
  await writeFile('tmp/review/shared-notes-production-report.json', JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))
} finally {
  // Never leave a synthetic verification note on the live site, even on failure.
  const remaining = await writer.evaluate(() => JSON.parse(localStorage.getItem('aop-reading-notes-v1') || '[]')).catch(() => [])
  for (const note of remaining) {
    if (api && note.shareToken) {
      const response = await owner.request.delete(`${api}/v1/notes/${note.id}`, {
        headers: { Origin: new URL(url).origin, Authorization: `Bearer ${note.shareToken}` },
      })
      if (response.status() !== 204) throw new Error(`Could not withdraw verification note ${note.id}`)
    }
  }
  await browser.close()
}
