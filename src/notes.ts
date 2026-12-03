import { useCallback, useEffect, useState } from 'react'

export type NoteAnchor = {
  chapter: string
  block: string
  endBlock?: string
  page: number
  language: 'zh' | 'en'
  quote: string
}

export type ReadingNote = NoteAnchor & {
  id: string
  comment: string
  created: number
  updated: number
  shareToken?: string
  shared?: { author: string; updated: number }
}

export type PublicNote = NoteAnchor & {
  id: string
  comment: string
  author: string
  created: number
  updated: number
}

export type NotesRequest = {
  chapter?: string
  block?: string
  tab?: 'local' | 'shared'
  draft?: NoteAnchor
}

// This is a public API address. Management credentials live only in the browser.
export const notesApi = (import.meta.env.VITE_NOTES_API_URL || '').replace(/\/$/, '')
const storageKey = 'aop-reading-notes-v1'
const localChange = 'aop-notes-change'

function validNote(value: unknown): value is ReadingNote {
  if (!value || typeof value !== 'object') return false
  const n = value as ReadingNote
  return typeof n.id === 'string' && /^[0-9a-f-]{36}$/.test(n.id) && typeof n.chapter === 'string' && typeof n.block === 'string'
    && (n.language === 'zh' || n.language === 'en') && Number.isInteger(n.page) && n.page > 0 && n.page <= 626
    && typeof n.quote === 'string' && n.quote.length <= 3000
    && typeof n.comment === 'string' && n.comment.length <= 5000
    && Number.isFinite(n.created) && Number.isFinite(n.updated) && n.created > 0 && n.updated > 0 && n.created <= 8.64e15 && n.updated <= 8.64e15
    && (n.shareToken === undefined || (typeof n.shareToken === 'string' && /^[0-9a-f]{64}$/.test(n.shareToken)))
    && (n.shared === undefined || (!!n.shareToken && typeof n.shared.author === 'string' && n.shared.author.length <= 40 && Number.isFinite(n.shared.updated)))
}

export function readNotes(): ReadingNote[] {
  const raw = localStorage.getItem(storageKey)
  if (!raw) return []
  const data: unknown = JSON.parse(raw)
  if (!Array.isArray(data) || !data.every(validNote)) throw new Error('本地笔记数据无法读取。请先导出备份，再处理浏览器存储。')
  return data
}

function storageError(error: unknown) {
  return error instanceof Error && error.message.includes('本地笔记数据')
    ? error
    : new Error('浏览器未能保存笔记，可能是存储已满或被禁用。请复制内容备份后重试。')
}

export function useReadingNotes() {
  const [state, setState] = useState<{ notes: ReadingNote[]; error: string }>(() => {
    try { return { notes: readNotes(), error: '' } }
    catch (e) { return { notes: [], error: storageError(e).message } }
  })
  useEffect(() => {
    const refresh = () => {
      try { setState({ notes: readNotes(), error: '' }) }
      catch (e) { setState(previous => ({ ...previous, error: storageError(e).message })) }
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) refresh()
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener(localChange, refresh)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener(localChange, refresh)
    }
  }, [])
  const mutate = useCallback((change: (notes: ReadingNote[]) => ReadingNote[]) => {
    try {
      const next = change(readNotes())
      try { localStorage.setItem(storageKey, JSON.stringify(next)) }
      catch { throw new Error('浏览器未能保存笔记，可能是存储已满或被禁用。请复制内容备份后重试。') }
      setState({ notes: next, error: '' })
      window.dispatchEvent(new Event(localChange))
      return next
    } catch (e) { throw e instanceof Error ? e : storageError(e) }
  }, [])
  return { ...state, mutate }
}

export async function requestNotes<T>(path: string, init?: RequestInit): Promise<T> {
  if (!notesApi) throw new Error('共享笔记服务尚未连接。本地笔记可以正常使用，内容不会丢失。')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15_000)
  try {
    const response = await fetch(`${notesApi}/v1/${path}`, { ...init, signal: controller.signal, credentials: 'omit' })
    if (!response.ok) {
      const result = await response.json().catch(() => ({}))
      throw new Error(result.error || (response.status === 429 ? '操作太频繁，请稍后再试。' : '共享服务暂时无法连接，请重试。'))
    }
    return response.status === 204 ? undefined as T : await response.json() as T
  } catch (e) {
    if (e instanceof TypeError || (e instanceof DOMException && e.name === 'AbortError')) {
      throw new Error('共享服务暂时无法连接，请检查网络后重试。本地笔记仍保留。')
    }
    throw e
  } finally { clearTimeout(timer) }
}

export async function withdrawNote(note: ReadingNote) {
  if (!note.shareToken) return
  await requestNotes(`notes/${note.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${note.shareToken}` },
  })
}

export function downloadNotes() {
  // Include capabilities so a restored backup can still withdraw its own shares.
  const raw = localStorage.getItem(storageKey) || '[]'
  const url = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, notes: JSON.parse(raw) }, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `空间与关卡-阅读笔记-${new Date().toISOString().slice(0, 10)}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function parseNotesBackup(raw: string): ReadingNote[] {
  const data = JSON.parse(raw)
  if (data.version !== 1 || !Array.isArray(data.notes) || !data.notes.every(validNote)) throw new Error('这不是有效的阅读笔记备份。')
  for (const note of data.notes as ReadingNote[]) {
    if (note.shareToken && !/^[0-9a-f]{64}$/.test(note.shareToken)) throw new Error('备份中的共享管理凭证无效。')
    if (note.shared && (typeof note.shared.author !== 'string' || !Number.isFinite(note.shared.updated))) throw new Error('备份中的共享记录无效。')
  }
  return data.notes
}
