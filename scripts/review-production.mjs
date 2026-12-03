import { chromium } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'

const url = process.argv[2] || 'http://127.0.0.1:4173/'
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || 'C:/Users/32797/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe', headless: true, ...(process.env.REVIEW_PROXY ? { proxy: { server: process.env.REVIEW_PROXY } } : {}) })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, colorScheme: 'light' })
const errors = []
const broken = []
const responses = []
page.on('pageerror', error => errors.push(error.message))
page.on('response', response => {
  const address = response.url()
  if (address.startsWith(url)) {
    responses.push({ path: address.replace(url, ''), status: response.status() })
    if (response.status() >= 400) broken.push({ url: address, status: response.status() })
  }
})
await mkdir('tmp/review', { recursive: true })
await page.goto(url)
await page.locator('.book-page').waitFor()
await page.evaluate(() => document.fonts.ready)
await page.screenshot({ path: 'tmp/review/production-desktop.png', fullPage: true })
await page.getByRole('link', { name: '开始阅读', exact: true }).click()
await page.locator('.book-prose').waitFor()
await page.evaluate(() => document.fonts.ready)
const metrics = await page.evaluate(() => {
  const prose = document.querySelector('.book-prose')
  return {
    width: prose.getBoundingClientRect().width,
    size: getComputedStyle(prose).fontSize,
    lineHeight: getComputedStyle(prose).lineHeight,
    overflow: document.documentElement.scrollWidth > innerWidth,
    fontLoaded: document.fonts.check('500 24px "Noto Serif SC Variable"', '建筑视角'),
    language: prose.lang,
    firstParagraph: prose.querySelector('p').textContent.slice(0, 80),
  }
})
await page.screenshot({ path: 'tmp/review/production-reader.png' })
await page.getByRole('button', { name: '搜索全书 Ctrl K', exact: true }).click()
await page.getByRole('combobox').fill('通道墓')
await page.getByRole('option').first().waitFor()
await page.getByRole('option').first().click()
await page.locator('.book-prose mark').first().waitFor()
const resultUrl = page.url()
await page.locator('.figure-button').first().click()
const image = page.locator('.zoom-image-wrap img')
await image.waitFor()
await page.waitForFunction(() => {
  const el = document.querySelector('.zoom-image-wrap img')
  return el.complete && el.naturalWidth > 0
})
await page.keyboard.press('Escape')
const next = page.locator('.next-chapter')
await next.click()
await page.locator('.chapter-header h1', { hasText: '关卡设计师的绘图方法' }).waitFor()
await page.setViewportSize({ width: 390, height: 844 })
await page.evaluate(() => window.scrollTo(0, 0))
await page.screenshot({ path: 'tmp/review/production-mobile.png' })
await page.getByRole('button', { name: '打开全书目录', exact: true }).click()
await page.locator('.sidebar.is-open').waitFor()
await page.keyboard.press('Escape')
await page.getByRole('button', { name: '切换深色模式', exact: true }).click()
await page.screenshot({ path: 'tmp/review/production-mobile-dark.png' })
const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
const manifestResponse = await page.request.get(new URL('book/manifest.json', url).href)
const manifest = await manifestResponse.json()
const contentChecks = await Promise.all(manifest.chapters.map(async chapter => {
  const response = await page.request.get(new URL(`book/${chapter.id}.json`, url).href)
  const data = await response.json()
  return { chapter: chapter.id, status: response.status(), blocks: data.blocks.length }
}))
const pdf = await page.request.head(new URL('book/original.pdf', url).href)
const report = { url, verifiedAt: new Date().toISOString(), metrics, mobileOverflow, resultUrl, errors, broken, pdfStatus: pdf.status(), chapters: contentChecks, responses: [...new Map(responses.map(r => [r.path, r])).values()] }
await writeFile('tmp/review/production-report.json', JSON.stringify(report, null, 2))
console.log(JSON.stringify({ url, metrics, mobileOverflow, resultUrl, errors, broken, pdfStatus: pdf.status(), chapters: contentChecks.length, requests: report.responses.length }, null, 2))
if (errors.length || broken.length || metrics.overflow || mobileOverflow || contentChecks.some(c => c.status !== 200 || !c.blocks)) throw new Error('Production verification failed')
await browser.close()
