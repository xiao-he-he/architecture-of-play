import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const api = 'http://127.0.0.1:8787'
const origin = 'http://127.0.0.1:5173'
const key = 'aop-reading-notes-v1'

async function open(page: Page) {
  await page.goto('/#/read/chapter-01')
  await page.locator('.book-prose').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('aop-readings') || '{}')['chapter-01']?.block)).toBeTruthy()
}

async function selectText(page: Page, crossParagraph = false) {
  const quote = await page.locator('.book-prose').evaluate((article, cross) => {
    const paragraphs = article.querySelectorAll('p[data-block]')
    const first = paragraphs[0]
    const last = cross ? paragraphs[1] : first
    const walker = document.createTreeWalker(first, NodeFilter.SHOW_TEXT)
    const start = walker.nextNode()!
    const end = cross ? document.createTreeWalker(last, NodeFilter.SHOW_TEXT).nextNode()! : start
    first.scrollIntoView({ block: 'center' })
    const range = document.createRange()
    range.setStart(start, 0)
    range.setEnd(end, Math.min(end.textContent!.length, 24))
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))
    return selection.toString().trim()
  }, crossParagraph)
  await expect(page.getByRole('button', { name: '加入阅读笔记', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '加入阅读笔记', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '添加阅读笔记', exact: true })).toBeVisible()
  return quote
}

async function manual(page: Page, text: string) {
  await page.locator('.reader-notes-launcher').getByRole('button', { name: '写笔记', exact: true }).click()
  await page.getByLabel('笔记内容', { exact: true }).fill(text)
  await page.getByRole('button', { name: '保存到本地笔记', exact: true }).click()
  await expect(page.locator('.reading-note-entry')).toContainText(text)
}

test.afterEach(async ({ page, request }) => {
  const notes = await page.evaluate(k => JSON.parse(localStorage.getItem(k) || '[]'), key).catch(() => [])
  for (const note of notes) {
    if (note.shareToken) await request.delete(`${api}/v1/notes/${note.id}`, { headers: { Origin: origin, Authorization: `Bearer ${note.shareToken}` } })
  }
})

test('selected text defaults to local storage, supports annotation and returns to its paragraph', async ({ page }) => {
  const writes: string[] = []
  page.on('request', request => { if (request.url().startsWith(api) && request.method() === 'PUT') writes.push(request.url()) })
  await open(page)
  const quote = await selectText(page, true)
  await expect(page.locator('.reading-note-quote')).toHaveText(quote)
  await page.getByLabel('我的批注（选填）').fill('空间的路径组织与玩家的预期有关。')
  await page.getByRole('button', { name: '保存到本地笔记', exact: true }).click()
  await expect(page.locator('.reading-note-entry')).toContainText('空间的路径组织')
  const saved = await page.evaluate(k => JSON.parse(localStorage.getItem(k)!)[0], key)
  expect(saved.quote).toBe(quote)
  expect(saved.endBlock).not.toBe(saved.block)
  expect(saved.shareToken).toBeUndefined()
  expect(writes).toEqual([])
  await page.keyboard.press('Escape')
  await expect(page.locator('.reading-note-mark')).toHaveCount(1)
  await page.reload()
  await page.getByRole('button', { name: '阅读笔记', exact: true }).click()
  await expect(page.locator('.reading-note-entry')).toContainText(quote)
  await page.locator('.reading-note-entry .note-location').click()
  await expect(page).toHaveURL(new RegExp(`/chapter-01/${saved.block}$`))
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const indent = await page.locator('.book-prose > p').first().evaluate(el => getComputedStyle(el).textIndent)
  expect(indent).toBe('40px')
})

test('manual notes can be edited, backed up, imported and deleted', async ({ page }) => {
  await open(page)
  await manual(page, '手写笔记：注意空间中的视线引导。')
  await page.getByRole('button', { name: '编辑批注', exact: true }).click()
  await page.getByLabel('笔记内容', { exact: true }).fill('更新：还应考虑节奏与尺度。')
  await page.getByRole('button', { name: '保存到本地笔记', exact: true }).click()
  await expect(page.locator('.reading-note-entry')).toContainText('更新：还应考虑节奏与尺度。')
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出备份', exact: true }).click()
  const backup = await downloadPromise
  expect(backup.suggestedFilename()).toContain('阅读笔记')
  const path = await backup.path()
  await page.getByRole('button', { name: '删除', exact: true }).click()
  await page.getByRole('button', { name: '确认删除', exact: true }).click()
  await expect(page.locator('.reading-note-entry')).toHaveCount(0)
  await page.locator('input[type=file]').setInputFiles(path!)
  await expect(page.locator('.reading-note-entry')).toHaveCount(1)
  await expect(page.locator('.reading-note-entry')).toContainText('更新：还应考虑节奏与尺度。')
})

test('named sharing is readable in another browser; edits stay local until republished, and withdrawal works', async ({ page, browser }) => {
  test.setTimeout(80_000)
  await open(page)
  const comment = `分享测试 ${crypto.randomUUID()} <img src=x onerror=alert(1)>`
  await manual(page, comment)
  await page.getByRole('button', { name: '分享', exact: true }).click()
  await expect(page.getByRole('radio', { name: '匿名', exact: true })).toBeChecked()
  await page.getByRole('radio', { name: '填写名字', exact: true }).check()
  await page.getByLabel('你的名字', { exact: true }).fill('小河')
  await page.getByRole('button', { name: '确认公开分享', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('所有读者')
  const another = await browser.newContext()
  try {
    const visitor = await another.newPage()
    await visitor.goto(`${origin}/#/read/chapter-01`)
    await visitor.getByRole('button', { name: '阅读笔记', exact: true }).click()
    await visitor.getByRole('tab', { name: '共享阅读笔记', exact: true }).click()
    const shared = visitor.locator('.reading-note-entry').filter({ hasText: comment })
    await expect(shared).toHaveCount(1)
    await expect(shared).toContainText('小河')
    await expect(shared.locator('img')).toHaveCount(0)
    expect(await visitor.evaluate(k => localStorage.getItem(k), key)).toBeNull()
    await page.getByRole('button', { name: '编辑批注', exact: true }).click()
    await page.getByLabel('笔记内容', { exact: true }).fill(`${comment} 本地修订`)
    await page.getByRole('button', { name: '保存到本地笔记', exact: true }).click()
    await expect(page.getByRole('button', { name: '更新共享版本', exact: true })).toBeVisible()
    await visitor.getByRole('tab', { name: '本地阅读笔记', exact: true }).click()
    await visitor.getByRole('tab', { name: '共享阅读笔记', exact: true }).click()
    await expect(shared).not.toContainText('本地修订')
    await page.getByRole('button', { name: '更新共享版本', exact: true }).click()
    await page.getByRole('button', { name: '确认公开分享', exact: true }).click()
    await expect(page.getByRole('button', { name: '已共享 · 修改署名', exact: true })).toBeVisible()
    await visitor.getByRole('tab', { name: '本地阅读笔记', exact: true }).click()
    await visitor.getByRole('tab', { name: '共享阅读笔记', exact: true }).click()
    await expect(shared).toContainText('本地修订')
    await page.getByRole('button', { name: '撤回共享', exact: true }).click()
    await page.getByRole('button', { name: '确认撤回', exact: true }).click()
    await expect(page.getByRole('status')).toContainText('本地笔记仍然保留')
    await visitor.getByRole('tab', { name: '本地阅读笔记', exact: true }).click()
    await visitor.getByRole('tab', { name: '共享阅读笔记', exact: true }).click()
    await expect(shared).toHaveCount(0)
    await expect(page.locator('.reading-note-entry')).toHaveCount(1)
  } finally { await another.close() }
})

test('anonymous publishing retries without duplication and never loses the local note on failure', async ({ page, request }) => {
  await open(page)
  const comment = `匿名分享 ${crypto.randomUUID()}`
  await manual(page, comment)
  await page.getByRole('button', { name: '分享', exact: true }).click()
  await page.route('**/v1/notes/*', route => route.request().method() === 'PUT' ? route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: '暂时无法分享，请重试。' }), headers: { 'Access-Control-Allow-Origin': origin } }) : route.continue())
  await page.getByRole('button', { name: '确认公开分享', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('暂时无法分享')
  const retained = await page.evaluate(k => JSON.parse(localStorage.getItem(k)!)[0], key)
  expect(retained.comment).toBe(comment)
  expect(retained.shareToken).toHaveLength(64)
  await page.unroute('**/v1/notes/*')
  await page.getByRole('button', { name: '确认公开分享', exact: true }).click()
  await expect(page.getByRole('button', { name: '已共享 · 修改署名', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '已共享 · 修改署名', exact: true }).click()
  await page.getByRole('button', { name: '确认公开分享', exact: true }).click()
  await expect(page.getByRole('button', { name: '已共享 · 修改署名', exact: true })).toBeVisible()
  const remote = await (await request.get(`${api}/v1/notes?chapter=chapter-01`)).json()
  const copies = remote.notes.filter((n: { id: string }) => n.id === retained.id)
  expect(copies).toHaveLength(1)
  expect(copies[0].author).toBe('')
  expect(JSON.stringify(remote)).not.toContain(retained.shareToken)
  expect(JSON.stringify(remote)).not.toContain('owner_hash')
})

test('a failed local write keeps the draft visible and does not claim success', async ({ page }) => {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === 'aop-reading-notes-v1') throw new DOMException('Full', 'QuotaExceededError')
      original.call(this, key, value)
    }
  })
  await open(page)
  await page.locator('.reader-notes-launcher').getByRole('button', { name: '写笔记', exact: true }).click()
  await page.getByLabel('笔记内容', { exact: true }).fill('这段内容在保存失败后应该还在。')
  await page.getByRole('button', { name: '保存到本地笔记', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('浏览器未能保存')
  await expect(page.getByLabel('笔记内容', { exact: true })).toHaveValue('这段内容在保存失败后应该还在。')
  expect(await page.evaluate(k => localStorage.getItem(k), key)).toBeNull()
  await page.keyboard.press('Escape')
  await expect(page.getByText('这段笔记还没有保存。', { exact: true })).toBeVisible()
})

test('mobile, keyboard operation and dark note dialogs remain accessible', async ({ page }) => {
  test.setTimeout(90_000)
  await open(page)
  await selectText(page)
  await page.getByLabel('我的批注（选填）').fill('可用键盘操作的批注')
  await page.getByRole('button', { name: '保存到本地笔记', exact: true }).click()
  await page.getByRole('tab', { name: /本地阅读笔记/ }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('tab', { name: '共享阅读笔记', exact: true })).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
    expect(await page.locator('.reading-notes-dialog').evaluate(el => el.scrollWidth > el.clientWidth)).toBe(false)
  }
  await page.getByRole('button', { name: '编辑批注', exact: true }).click()
  let results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
  expect(results.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }))).toEqual([])
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '切换深色模式', exact: true }).click()
  await page.getByRole('button', { name: '阅读笔记', exact: true }).click()
  await page.getByRole('button', { name: '分享', exact: true }).click()
  await page.getByRole('radio', { name: '填写名字', exact: true }).check()
  results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
  expect(results.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }))).toEqual([])
})
