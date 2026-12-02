import { expect, test, type Page } from '@playwright/test'
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve('public/book')
const book = JSON.parse(readFileSync(resolve(root, 'manifest.json'), 'utf8'))

async function openChapter(page: Page, chapter = 'chapter-01', block = '') {
  await page.goto(`/#/read/${chapter}${block ? `/${block}` : ''}`)
  await page.locator('.book-prose').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('aop-readings') || '{}')[location.hash.split('/')[2]]?.block)).toBeTruthy()
}

test('all chapters, figures, headings and search targets resolve to real book content', () => {
  expect(book.chapters.filter((c: { number: number }) => c.number)).toHaveLength(13)
  let figures = 0
  let tables = 0
  const blockMaps = new Map<string, Set<string>>()
  for (const meta of book.chapters) {
    const chapter = JSON.parse(readFileSync(resolve(root, `${meta.id}.json`), 'utf8'))
    expect(chapter.blocks.length).toBeGreaterThan(0)
    const ids = new Set<string>(chapter.blocks.map((b: { id: string }) => b.id))
    expect(ids.size).toBe(chapter.blocks.length)
    blockMaps.set(meta.id, ids)
    for (const heading of meta.headings) expect(ids.has(heading.id)).toBe(true)
    for (const block of chapter.blocks) {
      expect(block.text).not.toContain('\uFFFD')
      if (block.type === 'figure') {
        expect(existsSync(resolve(root, block.src))).toBe(true)
        expect(block.width).toBeGreaterThan(0)
        expect(block.height).toBeGreaterThan(0)
        figures++
      }
      if (block.type === 'table') {
        expect(block.headers.length).toBe(block.rows[0].length)
        tables++
      }
    }
  }
  expect(figures).toBe(book.stats.figures)
  expect(tables).toBe(2)
  const index = JSON.parse(readFileSync(resolve(root, 'search-index.json'), 'utf8'))
  for (const entry of index) expect(blockMaps.get(entry.chapter)?.has(entry.id)).toBe(true)
})

test('the book opens into real reflowable text with a bounded reading measure', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /建筑视角下的\s*关卡设计/ })).toBeVisible()
  await page.getByRole('link', { name: '开始阅读', exact: true }).click()
  await expect(page.locator('.book-prose > p').first()).toContainText(/游戏设计师/)
  await expect(page.locator('.book-prose')).toHaveAttribute('lang', 'zh-CN')
  const metrics = await page.locator('.book-prose').evaluate(el => ({ width: el.getBoundingClientRect().width, font: getComputedStyle(el).fontSize, overflow: document.documentElement.scrollWidth > innerWidth }))
  expect(metrics.width).toBeGreaterThanOrEqual(680)
  expect(metrics.width).toBeLessThanOrEqual(800)
  expect(metrics.font).toBe('20px')
  expect(metrics.overflow).toBe(false)
})

test('the full table of contents links directly to a section', async ({ page }) => {
  await page.goto('/#/contents')
  await page.getByRole('button', { name: '展开游戏空间的基本构成', exact: true }).click()
  const heading = page.locator('.contents-subsections').getByRole('link', { name: /建筑空间的组织/ })
  await heading.click()
  await expect(page).toHaveURL(/#\/read\/chapter-04\/b\d+/)
  await expect(page.locator('.book-prose')).toBeVisible()
  await expect.poll(async () => page.locator('.section-heading.level-2').first().evaluate(el => Math.round(el.getBoundingClientRect().top))).toBeGreaterThanOrEqual(95)
  await expect(page.locator('.page-outline .active')).toContainText('建筑空间的组织')
})

test('search finds full-text passages and jumps to the matching paragraph', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '搜索全书 Ctrl K', exact: true }).click()
  await page.getByRole('combobox').fill('通道墓')
  const result = page.getByRole('option').first()
  await expect(result).toContainText('通道墓')
  await result.click()
  await expect(page).toHaveURL(/#\/read\/chapter-\d+\/b\d+\?find=/)
  await expect(page.locator('.book-prose mark').first()).toContainText('通道墓')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('Chinese search and keyboard selection work without blocking reading', async ({ page }) => {
  await page.goto('/')
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox').fill('迷宫')
  await expect(page.getByRole('option').first()).toBeVisible()
  await expect(page.getByRole('option').first()).toContainText(/Labyrinth|Maze|迷宫/)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/#\/read\//)
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('font size and night mode survive reload', async ({ page }) => {
  await openChapter(page)
  await page.getByRole('button', { name: '阅读设置', exact: true }).click()
  await page.getByRole('button', { name: 'Aa 大', exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(page.locator('.book-prose')).toHaveCSS('font-size', '22px')
  await page.getByRole('button', { name: '切换深色模式', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.reload()
  await expect(page.locator('.book-prose')).toHaveCSS('font-size', '22px')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('reading position resumes at the same paragraph', async ({ page }) => {
  await openChapter(page)
  const block = page.locator('.section-heading.level-3').nth(3)
  await block.evaluate(el => window.scrollTo({ top: scrollY + el.getBoundingClientRect().top - 105, behavior: 'instant' }))
  const id = await block.getAttribute('id')
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('aop-readings') || '{}')['chapter-01']?.block)).toBe(id)
  const before = await page.evaluate(() => scrollY)
  await page.reload()
  await page.locator('.book-prose').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await expect.poll(() => page.evaluate(y => Math.abs(scrollY - y), before)).toBeLessThan(30)
})

test('lazy illustrations reserve their space before image data arrives', async ({ page }) => {
  await page.route('**/book/figures/**', route => route.abort())
  await openChapter(page)
  const geometry = await page.locator('.figure-button img').first().evaluate((el: HTMLImageElement) => ({ width: el.getBoundingClientRect().width, height: el.getBoundingClientRect().height, expectedRatio: Number(el.getAttribute('width')) / Number(el.getAttribute('height')) }))
  expect(geometry.height).toBeGreaterThan(100)
  expect(geometry.width / geometry.height).toBeCloseTo(geometry.expectedRatio, 1)
})

test('bookmarks can be saved while reading and reopened or deleted', async ({ page }) => {
  await openChapter(page)
  await page.locator('.section-heading.level-2').nth(1).evaluate(el => window.scrollTo({ top: scrollY + el.getBoundingClientRect().top - 105, behavior: 'instant' }))
  await page.waitForTimeout(500)
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('aop-readings') || '{}')['chapter-01'].block)
  await page.getByRole('button', { name: '我的书签', exact: true }).click()
  await page.getByRole('button', { name: '保存当前位置', exact: true }).click()
  const entry = page.locator('.bookmark-entry > a')
  await expect(entry).toHaveCount(1)
  await expect(entry).toHaveAttribute('href', `#/read/chapter-01/${before}`)
  await entry.click()
  await expect(page).toHaveURL(new RegExp(`/chapter-01/${before}$`))
  await page.getByRole('button', { name: '我的书签', exact: true }).click()
  await page.getByRole('button', { name: /删除建筑与关卡设计简史/ }).click()
  await expect(page.locator('.bookmark-entry')).toHaveCount(0)
})

test('notes and illustrations open with keyboard-dismissable dialogs', async ({ page }) => {
  await openChapter(page)
  await page.locator('.note-ref').first().click()
  await expect(page.getByRole('dialog', { name: '注释 1', exact: true })).toBeVisible()
  await expect(page.locator('.note-content')).toContainText('Crawford')
  await page.keyboard.press('Escape')
  await page.locator('.figure-button').first().click()
  await expect(page.locator('.image-dialog')).toBeVisible()
  const image = page.locator('.zoom-image-wrap img')
  await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('chapter pagination preserves a continuous reading path', async ({ page }) => {
  await openChapter(page)
  await page.locator('.next-chapter').click()
  await expect(page).toHaveURL(/#\/read\/chapter-02$/)
  await expect(page.locator('.chapter-header h1')).toHaveText('关卡设计师的绘图方法')
  await page.locator('.previous-chapter').click()
  await expect(page.locator('.chapter-header h1')).toHaveText('建筑与关卡设计简史')
})

test('references to another chapter are usable reading links', async ({ page }) => {
  await openChapter(page)
  const reference = page.locator('.book-prose .cross-reference[href="#/read/chapter-03"]').first()
  await expect(reference).toHaveText(/第\s*(三|3)\s*章/)
  await reference.click()
  await expect(page.locator('.chapter-header h1')).toHaveText('关卡设计工作流')
})

test('mobile navigation, local outline and all narrow layouts remain usable', async ({ page }) => {
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/')
    await page.locator('.book-page').waitFor()
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
    await page.goto('/#/contents')
    await page.locator('.contents-page').waitFor()
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
    await openChapter(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: '打开全书目录', exact: true }).click()
  await expect(page.locator('.sidebar.is-open')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.sidebar')).not.toHaveClass(/is-open/)
  await page.locator('.mobile-reading-tools button').click()
  await expect(page.locator('.mobile-outline')).toBeVisible()
  await page.locator('.mobile-outline a').nth(1).click()
  await expect(page.locator('.mobile-outline')).toHaveCount(0)
  await expect(page).toHaveURL(/#\/read\/chapter-01\/b\d+/)
})

test('all 19 reading sections open without runtime errors', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('/')
  for (const chapter of book.chapters) {
    await page.goto(`/#/read/${chapter.id}`)
    await expect(page.locator('.chapter-header h1')).toHaveText(chapter.title)
    await expect(page.locator('.book-prose')).not.toBeEmpty()
  }
  expect(errors).toEqual([])
})

test('reduced motion is respected and focus mode keeps the reading width', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openChapter(page)
  await page.getByRole('button', { name: '专注阅读', exact: true }).click()
  await expect(page.locator('.sidebar')).not.toBeVisible()
  await expect(page.locator('.book-prose')).toHaveCSS('width', '720px')
  await expect(page.locator('.top-reading-progress > span')).toHaveCSS('transition-duration', '0s')
  await page.getByRole('button', { name: '显示目录', exact: true }).click()
  await expect(page.locator('.sidebar')).toBeVisible()
})
