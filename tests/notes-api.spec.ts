import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'

const api = 'http://127.0.0.1:8787/v1'
const origin = 'http://127.0.0.1:5173'
const chapter = JSON.parse(readFileSync('public/book/chapter-01.json', 'utf8'))
const block = chapter.blocks.find((b: { type: string }) => b.type === 'p')
const content = { chapter: 'chapter-01', block: block.id, endBlock: block.id, page: block.page, language: 'zh', quote: '摘录', comment: '批注', author: '' }
const token = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('')

test('public storage is persistent, idempotent, filtered and protected from unauthorized modification', async ({ request }) => {
  const id = crypto.randomUUID()
  const secret = token()
  const headers = { Origin: origin, Authorization: `Bearer ${secret}` }
  try {
    const created = await request.put(`${api}/notes/${id}`, { headers, data: content })
    expect(created.status()).toBe(200)
    const note = await created.json()
    expect(note.id).toBe(id)
    const replay = await request.put(`${api}/notes/${id}`, { headers, data: { ...content, comment: '更新后的批注', author: '测试读者' } })
    expect(replay.status()).toBe(200)
    const data = await (await request.get(`${api}/notes?chapter=chapter-01&block=${block.id}`)).json()
    expect(data.notes.filter((n: { id: string }) => n.id === id)).toHaveLength(1)
    expect(data.notes.find((n: { id: string }) => n.id === id).comment).toBe('更新后的批注')
    expect(JSON.stringify(data)).not.toMatch(/owner_hash|shareToken/)
    const stranger = { Origin: origin, Authorization: `Bearer ${token()}` }
    expect((await request.delete(`${api}/notes/${id}`, { headers: stranger })).status()).toBe(403)
    expect((await request.put(`${api}/notes/${id}`, { headers: stranger, data: content })).status()).toBe(403)
    expect((await request.delete(`${api}/notes/${id}`, { headers: { Origin: origin } })).status()).toBe(401)
    const anchors = await (await request.get(`${api}/anchors?chapter=chapter-01`)).json()
    expect(anchors.anchors.some((a: { block: string; count: number }) => a.block === block.id && a.count > 0)).toBe(true)
    const past = await (await request.get(`${api}/notes?chapter=chapter-01&cursor=${note.created}:${id}`)).json()
    expect(past.notes.some((n: { id: string }) => n.id === id)).toBe(false)
    expect((await request.get(`${api}/notes?chapter=not-a-chapter`)).status()).toBe(400)
    expect((await request.get(`${api}/notes?cursor=invalid`)).status()).toBe(400)
  } finally {
    expect((await request.delete(`${api}/notes/${id}`, { headers })).status()).toBe(204)
    expect((await request.delete(`${api}/notes/${id}`, { headers })).status()).toBe(204)
  }
})

test('API rejects oversized, invalid and cross-origin writes without storing them', async ({ request }) => {
  const id = crypto.randomUUID()
  const headers = { Origin: origin, Authorization: `Bearer ${token()}` }
  for (const patch of [{ chapter: 'bogus' }, { block: 'b999999' }, { page: 99999 }, { language: 'xx' }, { author: '名'.repeat(41) }, { quote: '', comment: '' }, { comment: '字'.repeat(5001) }]) {
    expect((await request.put(`${api}/notes/${id}`, { headers, data: { ...content, ...patch } })).status()).toBe(400)
  }
  expect((await request.put(`${api}/notes/${id}`, { headers, data: { ...content, comment: '字'.repeat(32_001) } })).status()).toBe(413)
  const denied = await request.put(`${api}/notes/${id}`, { headers: { ...headers, Origin: 'https://example.com' }, data: content })
  expect(denied.status()).toBe(403)
  expect(denied.headers()['access-control-allow-origin']).toBeUndefined()
  const preflight = await request.fetch(`${api}/notes/${id}`, { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'authorization,content-type' } })
  expect(preflight.status()).toBe(204)
  expect(preflight.headers()['access-control-allow-origin']).toBe(origin)
})
