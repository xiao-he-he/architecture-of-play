import bookAnchors from './book-anchors.json'

const anchors: Record<string, Record<string, number>> = bookAnchors
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const columns = 'id, chapter, block, end_block AS endBlock, page, language, quote, comment, author, created, updated'

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

function checkChapter(chapter: string) {
  if (!Object.hasOwn(anchors, chapter)) throw new HttpError(400, '无效的书籍章节。')
}

function checkBlock(chapter: string, block: string) {
  if (!Object.hasOwn(anchors[chapter], block)) throw new HttpError(400, '无效的正文段落。')
}

async function readBody(request: Request) {
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) throw new HttpError(415, '请使用 JSON 格式。')
  if (Number(request.headers.get('Content-Length')) > 32_000) throw new HttpError(413, '笔记内容过长。')
  const reader = request.body?.getReader()
  if (!reader) throw new HttpError(400, '缺少笔记内容。')
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 32_000) { await reader.cancel(); throw new HttpError(413, '笔记内容过长。') }
      chunks.push(value)
    }
  } finally { reader.releaseLock() }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
  try {
    const data: unknown = JSON.parse(new TextDecoder().decode(bytes))
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error()
    return data as Record<string, unknown>
  } catch { throw new HttpError(400, '笔记内容格式错误。') }
}

function text(data: Record<string, unknown>, field: string, max: number) {
  const value = data[field]
  if (typeof value !== 'string' || value.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) {
    throw new HttpError(400, '笔记字段或长度不符合要求。')
  }
  return value.trim()
}

async function ownerHash(request: Request) {
  const token = request.headers.get('Authorization')?.match(/^Bearer ([0-9a-f]{64})$/)?.[1]
  if (!token) throw new HttpError(401, '缺少这条笔记的管理凭证。')
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
}

async function handle(request: Request, env: Env) {
  const url = new URL(request.url)
  if (request.method === 'GET' && url.pathname === '/v1/health') return Response.json({ ok: true })
  if (request.method === 'GET' && (url.pathname === '/v1/notes' || url.pathname === '/v1/anchors')) {
    const chapter = url.searchParams.get('chapter') || ''
    const block = url.searchParams.get('block') || ''
    if (chapter) checkChapter(chapter)
    if (block) {
      if (!chapter) throw new HttpError(400, '段落筛选需要指定章节。')
      checkBlock(chapter, block)
    }
    if (url.pathname === '/v1/anchors') {
      if (!chapter) throw new HttpError(400, '请指定章节。')
      const result = await env.DB.prepare('SELECT block, COUNT(*) AS count FROM shared_notes WHERE chapter = ? GROUP BY block').bind(chapter).all()
      return Response.json({ anchors: result.results })
    }
    const cursor = url.searchParams.get('cursor') || ''
    if (cursor && !/^\d{13}:[0-9a-f-]{36}$/.test(cursor)) throw new HttpError(400, '无效的分页位置。')
    const where: string[] = []
    const values: (string | number)[] = []
    if (chapter) { where.push('chapter = ?'); values.push(chapter) }
    if (block) { where.push('block = ?'); values.push(block) }
    if (cursor) {
      const [created, id] = cursor.split(':')
      where.push('(created < ? OR (created = ? AND id < ?))')
      values.push(Number(created), Number(created), id)
    }
    const data = await env.DB.prepare(`SELECT ${columns} FROM shared_notes ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created DESC, id DESC LIMIT 31`).bind(...values).all<{ id: string; created: number }>()
    const notes = data.results.slice(0, 30)
    const last = notes.at(-1)
    return Response.json({ notes, cursor: data.results.length > 30 && last ? `${last.created}:${last.id}` : '' })
  }
  const id = url.pathname.match(/^\/v1\/notes\/([0-9a-f-]+)$/)?.[1]
  if (!id || !uuidPattern.test(id)) throw new HttpError(404, '找不到这个笔记接口。')
  if (request.method !== 'PUT' && request.method !== 'DELETE') throw new HttpError(405, '不支持的操作。')
  const hash = await ownerHash(request)
  const ip = request.headers.get('CF-Connecting-IP') || 'local-development'
  if (!(await env.WRITE_LIMITER.limit({ key: `write:${ip}` })).success) throw new HttpError(429, '操作太频繁，请稍后再试。')
  if (request.method === 'DELETE') {
    const result = await env.DB.prepare('DELETE FROM shared_notes WHERE id = ? AND owner_hash = ? RETURNING id').bind(id, hash).first()
    if (!result) {
      const exists = await env.DB.prepare('SELECT id FROM shared_notes WHERE id = ?').bind(id).first()
      if (exists) throw new HttpError(403, '只能撤回你自己分享的笔记。')
    }
    return new Response(null, { status: 204 })
  }
  const data = await readBody(request)
  const chapter = text(data, 'chapter', 40)
  checkChapter(chapter)
  const block = text(data, 'block', 16)
  const endBlock = text(data, 'endBlock', 16)
  checkBlock(chapter, block)
  checkBlock(chapter, endBlock)
  const quote = text(data, 'quote', 3000)
  const comment = text(data, 'comment', 5000)
  const author = text(data, 'author', 40)
  if (!quote && !comment) throw new HttpError(400, '摘录与批注不能同时为空。')
  if (data.language !== 'zh' && data.language !== 'en') throw new HttpError(400, '无效的正文语言。')
  if (data.page !== anchors[chapter][block]) throw new HttpError(400, '原书页码与段落不对应。')
  const now = Date.now()
  // A single conditional UPSERT prevents ownership races and duplicate retries.
  // Neither the raw capability nor its hash is ever included in public results.
  const row = await env.DB.prepare(`INSERT INTO shared_notes
    (id, owner_hash, chapter, block, end_block, page, language, quote, comment, author, created, updated)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      quote = excluded.quote, comment = excluded.comment, author = excluded.author, updated = excluded.updated
    WHERE shared_notes.owner_hash = excluded.owner_hash
      AND shared_notes.chapter = excluded.chapter AND shared_notes.block = excluded.block
      AND shared_notes.end_block = excluded.end_block AND shared_notes.language = excluded.language
    RETURNING ${columns}`)
    .bind(id, hash, chapter, block, endBlock, data.page, data.language, quote, comment, author, now, now).first()
  if (!row) throw new HttpError(403, '这条笔记的管理凭证或原文位置不匹配。')
  return Response.json(row)
}

export default {
  async fetch(request, env): Promise<Response> {
    const origin = request.headers.get('Origin') || ''
    const permitted = env.ALLOWED_ORIGINS.split(',').includes(origin)
    const headers = new Headers({
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      Vary: 'Origin',
    })
    if (permitted) {
      headers.set('Access-Control-Allow-Origin', origin)
      headers.set('Access-Control-Allow-Methods', 'GET, PUT, DELETE, OPTIONS')
      headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization')
      headers.set('Access-Control-Max-Age', '86400')
    }
    let response: Response
    try {
      if ((origin && !permitted) || (!origin && !['GET', 'OPTIONS'].includes(request.method))) throw new HttpError(403, '请求来源不受支持。')
      response = request.method === 'OPTIONS' ? new Response(null, { status: 204 }) : await handle(request, env)
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500
      if (status === 500) console.error(JSON.stringify({ event: 'notes-api-error', message: e instanceof Error ? e.message : 'Unknown error' }))
      response = Response.json({ error: e instanceof HttpError ? e.message : '共享服务暂时不可用，请稍后重试。本地笔记仍保留。' }, { status })
      if (status === 429) response.headers.set('Retry-After', '60')
    }
    for (const [name, value] of headers) response.headers.set(name, value)
    return response
  },
} satisfies ExportedHandler<Env>
