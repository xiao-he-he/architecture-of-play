import { readFile, writeFile } from 'node:fs/promises'

const manifest = JSON.parse(await readFile(new URL('../public/book/manifest.json', import.meta.url), 'utf8'))
const entries = await Promise.all(manifest.chapters.map(async chapter => {
  const data = JSON.parse(await readFile(new URL(`../public/book/${chapter.id}.json`, import.meta.url), 'utf8'))
  return [chapter.id, Object.fromEntries(data.blocks.map(block => [block.id, block.page]))]
}))
await writeFile(new URL('../worker/book-anchors.json', import.meta.url), JSON.stringify(Object.fromEntries(entries)))
console.log(`Validated note anchors for ${entries.length} chapters.`)
