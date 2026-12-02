import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve('public/book')
const read = (path: string) => JSON.parse(readFileSync(resolve(root, path), 'utf8'))
const book = read('manifest.json')
const inlineTags = (value = '') => [...value.replace(/<(em|strong)>([\s.,;:!?…—–，。；：！？、]*)<\/\1>/g, '$2').matchAll(/<\/?(?:em|strong|sup)\b[^>]*>/g)].map(m => m[0]).sort()
const joinedTags = (value = '') => inlineTags(value.replace(/<\/(em|strong)>(\s*)<\1>/g, '$2'))

test('the complete Chinese edition preserves original paragraphs, notes, figures and tables', () => {
  let characters = 0
  let translated = 0
  for (const meta of book.chapters) {
    const chinese = read(`${meta.id}.json`)
    const english = read(`en/${meta.id}.json`)
    expect(chinese.blocks.map((b: { id: string }) => b.id)).toEqual(english.blocks.map((b: { id: string }) => b.id))
    for (let i = 0; i < english.blocks.length; i++) {
      const source = english.blocks[i]
      const target = chinese.blocks[i]
      expect(target.page).toBe(source.page)
      expect(target.type).toBe(source.type)
      const sameRuns = JSON.stringify(inlineTags(target.html)) === JSON.stringify(inlineTags(source.html))
      expect(sameRuns || JSON.stringify(joinedTags(target.html)) === JSON.stringify(joinedTags(source.html)), `${meta.id}/${target.id}: emphasis`).toBe(true)
      expect([...(target.html || '').matchAll(/data-note="(\d+)">(\d+)/g)].map(m => m.slice(1).join(':')).sort()).toEqual([...(source.html || '').matchAll(/data-note="(\d+)">(\d+)/g)].map(m => m.slice(1).join(':')).sort())
      if (source.src) expect(target.src).toBe(source.src)
      if (source.type === 'table') {
        expect(target.headers.length).toBe(source.headers.length)
        expect(target.rows.map((r: string[]) => r.length)).toEqual(source.rows.map((r: string[]) => r.length))
      }
      if (source.text.trim()) translated++
      const count = (target.text.match(/[\u3400-\u9fff]/g) || []).length
      characters += count
      if (['p', 'li', 'quote'].includes(source.type) && source.text.split(/\s+/).length > 25) expect(count, `${meta.id}/${target.id}`).toBeGreaterThanOrEqual(8)
      if (source.type === 'heading') {
        expect(target.originalText).toBe(source.text)
        expect(meta.headings.find((h: { id: string }) => h.id === source.id)?.zh).toBe(target.text)
      }
    }
  }
  expect(characters).toBeGreaterThan(200_000)
  expect(characters).toBe(book.translation.characters)
  expect(translated).toBe(book.translation.blocks)
})

test('English terms find the corresponding Chinese passage', async ({ page }) => {
  await page.goto('/')
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox').fill('Newgrange')
  const result = page.getByRole('option').first()
  await expect(result).toContainText('Newgrange')
  await result.click()
  await expect(page).toHaveURL(/#\/read\/chapter-01\/b\d+\?find=Newgrange/)
  await expect(page.locator('.book-prose')).toHaveAttribute('lang', 'zh-CN')
  const block = await page.evaluate(() => decodeURIComponent(location.hash).split('/')[3].split('?')[0])
  await expect(page.locator(`#${block}`)).toContainText(/[\u3400-\u9fff]/)
})

test('Chinese paragraphs indent two characters while notes, figures and lists retain their own alignment', async ({ page }) => {
  await page.goto('/#/read/chapter-01')
  const paragraph = page.locator('.book-prose > p').first()
  await expect(paragraph).toHaveCSS('text-indent', '40px')
  await expect(page.locator('#b0021 > #b0023.paragraph-continuation')).toHaveCount(1)
  await expect(page.locator('#b0021')).toContainText(/柱子.*看起来/)
  await expect(page.locator('.book-list-item p').first()).toHaveCSS('text-indent', '0px')
  await expect(page.locator('figcaption').first()).toHaveCSS('text-indent', '0px')
  await page.getByRole('button', { name: '阅读设置', exact: true }).click()
  await page.getByRole('button', { name: 'Aa 大', exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(paragraph).toHaveCSS('text-indent', '44px')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(paragraph).toHaveCSS('text-indent', '42px')
})

test('switching languages preserves the paragraph and the chosen language survives reload', async ({ page }) => {
  await page.goto('/#/read/chapter-01')
  await page.locator('.book-prose').waitFor()
  await page.evaluate(() => document.fonts.ready)
  const target = page.locator('.section-heading.level-3').nth(3)
  await target.evaluate(el => window.scrollTo({ top: scrollY + el.getBoundingClientRect().top - 105, behavior: 'instant' }))
  const id = await target.getAttribute('id')
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('aop-readings') || '{}')['chapter-01']?.block)).toBe(id)
  await page.getByRole('button', { name: '阅读设置', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'English', exact: true }).click()
  await expect(page.locator('.book-prose')).toHaveAttribute('lang', 'en')
  await page.keyboard.press('Escape')
  await expect.poll(() => target.evaluate(el => Math.abs(el.getBoundingClientRect().top - 105))).toBeLessThan(35)
  await page.reload()
  await expect(page.locator('.book-prose')).toHaveAttribute('lang', 'en')
  await expect(page.locator('.book-prose > p').first()).toContainText('A lot of game designers')
  await page.getByRole('button', { name: '阅读设置', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: '中文译文', exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(page.locator('.book-prose')).toHaveAttribute('lang', 'zh-CN')
  await expect(page.locator('.book-prose > p').first()).toContainText('游戏设计师')
})
