import { chromium } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'

const url = process.argv[2] || 'http://127.0.0.1:5173/'
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || 'C:/Users/32797/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe' })
await mkdir('tmp/review', { recursive: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, colorScheme: 'light' })
const errors = []
page.on('pageerror', error => errors.push(error.message))
await page.goto(`${url}#/read/chapter-01`)
await page.locator('.book-prose').waitFor()
await page.evaluate(() => document.fonts.ready)
await page.locator('.book-prose > p').first().evaluate(el => {
  el.scrollIntoView({ block: 'center' })
  const range = document.createRange()
  range.selectNodeContents(el)
  window.getSelection().removeAllRanges()
  window.getSelection().addRange(range)
  document.dispatchEvent(new Event('selectionchange'))
})
await page.getByRole('button', { name: '加入阅读笔记', exact: true }).waitFor()
await page.screenshot({ path: 'tmp/review/notes-selection-desktop.png' })
await page.getByRole('button', { name: '加入阅读笔记', exact: true }).click()
await page.getByLabel('我的批注（选填）').fill('建筑不仅提供形式上的参照，也帮助我们理解玩家如何感受、阅读和使用空间。')
await page.screenshot({ path: 'tmp/review/notes-editor-desktop.png' })
await page.getByRole('button', { name: '保存到本地笔记', exact: true }).click()
await page.screenshot({ path: 'tmp/review/notes-list-desktop.png' })
await page.getByRole('button', { name: '分享', exact: true }).click()
await page.getByRole('radio', { name: '填写名字', exact: true }).check()
await page.getByLabel('你的名字', { exact: true }).fill('读者')
await page.screenshot({ path: 'tmp/review/notes-share-desktop.png' })
await page.keyboard.press('Escape')
await page.keyboard.press('Escape')
await page.setViewportSize({ width: 390, height: 844 })
await page.getByRole('button', { name: '切换深色模式', exact: true }).click()
await page.screenshot({ path: 'tmp/review/notes-reader-mobile-dark.png' })
await page.getByRole('button', { name: '阅读笔记', exact: true }).click()
await page.screenshot({ path: 'tmp/review/notes-list-mobile-dark.png' })
await page.getByRole('button', { name: '编辑批注', exact: true }).click()
await page.screenshot({ path: 'tmp/review/notes-editor-mobile-dark.png' })
const geometry = []
for (const width of [320, 390, 768, 1024, 1440]) {
  await page.setViewportSize({ width, height: 1000 })
  geometry.push(await page.evaluate(() => ({ width: innerWidth, documentWidth: document.documentElement.scrollWidth, dialogWidth: document.querySelector('.reading-notes-dialog').getBoundingClientRect().width, dialogOverflow: document.querySelector('.reading-notes-dialog').scrollWidth > document.querySelector('.reading-notes-dialog').clientWidth })))
}
await writeFile('tmp/review/notes-report.json', JSON.stringify({ url, errors, geometry }, null, 2))
console.log(JSON.stringify({ url, errors, geometry }, null, 2))
if (errors.length || geometry.some(g => g.documentWidth > g.width || g.dialogOverflow)) throw new Error('Notes visual verification failed')
await browser.close()
