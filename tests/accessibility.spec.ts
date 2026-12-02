import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

test('reading, contents and the search dialog have no WCAG A/AA violations', async ({ page }) => {
  test.setTimeout(90_000)
  for (const path of ['/#/book', '/#/contents', '/#/read/chapter-01']) {
    await page.goto(path)
    await page.locator('main').waitFor()
    await page.evaluate(() => document.fonts.ready)
    if (path.includes('contents')) {
      await page.getByRole('button', { name: '展开全部', exact: true }).click()
      await page.getByRole('button', { name: '完整层级', exact: true }).click()
    }
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    expect(results.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.map(n => n.target) }))).toEqual([])
  }
  await page.getByRole('button', { name: '搜索全书 Ctrl K', exact: true }).click()
  await page.getByRole('combobox').fill('Newgrange')
  await page.getByRole('option').first().waitFor()
  const search = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(search.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.map(n => n.target) }))).toEqual([])
})

test('night reading and the mobile chapter drawer remain accessible', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#/read/chapter-04')
  await page.locator('.book-prose').waitFor()
  await page.getByRole('button', { name: '切换深色模式', exact: true }).click()
  const night = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(night.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.map(n => n.target) }))).toEqual([])
  await page.getByRole('button', { name: '打开全书目录', exact: true }).click()
  const drawer = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(drawer.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.map(n => n.target) }))).toEqual([])
})
