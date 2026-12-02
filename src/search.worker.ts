/// <reference lib="webworker" />
import type { ChapterMeta, SearchEntry, SearchResult } from './types'

let entries: (SearchEntry & { normalized: string })[] = []
const synonyms: Record<string, string[]> = {
  '空间': ['space', 'spatial'], '建筑': ['architecture', 'architectural'], '关卡': ['level design'],
  '视线': ['sight line'], '迷宫': ['maze', 'labyrinth'], '叙事': ['narrative', 'storytelling'],
  '图底': ['figure–ground', 'figure-ground'], '图底关系': ['figure–ground', 'figure-ground'],
  '灰盒': ['graybox', 'greybox'], '原型': ['prototype', 'prototyping'], '声音': ['sound'],
  '音乐': ['music'], '奖励': ['reward'], '教学': ['tutorial', 'teaching'],
  '引导': ['guidance', 'wayfinding'], '地标': ['landmark'], '尺度': ['scale', 'size'],
  '程序生成': ['procedural'], '社交': ['social'], '节奏': ['rhythm', 'pacing'],
  '工作流': ['workflow'], '绘图': ['drawing'], '光照': ['lighting'], '镜头': ['camera'],
}

self.onmessage = async (event: MessageEvent) => {
  const message = event.data
  if (message.type === 'init') {
    try {
      const response = await fetch(message.url)
      if (!response.ok) throw new Error('索引暂时无法载入')
      const index: SearchEntry[] = await response.json()
      const chapters: ChapterMeta[] = message.chapters
      const titles: SearchEntry[] = chapters.map(c => ({ chapter: c.id, id: '', text: `${c.title} · ${c.english}。${c.description}`, type: 'chapter', page: c.startPage }))
      const translations = new Map(chapters.flatMap(c => c.headings.map(h => [`${c.id}/${h.id}`, h.zh])))
      entries = [...titles, ...index].map(e => ({ ...e, normalized: `${e.text} ${e.original || ''} ${translations.get(`${e.chapter}/${e.id}`) || ''}`.toLowerCase() }))
      self.postMessage({ type: 'ready' })
    } catch {
      self.postMessage({ type: 'error', error: '全文索引暂时无法打开，请关闭后重试。' })
    }
    return
  }
  if (message.type === 'search') {
    const query = String(message.query).trim().toLowerCase()
    if (!query) { self.postMessage({ type: 'results', id: message.id, results: [], total: 0 }); return }
    const terms = [query, ...(synonyms[query] || [])]
    const results: SearchResult[] = []
    for (const entry of entries) {
      let index = -1
      let exact = false
      for (const term of terms) {
        const at = entry.normalized.indexOf(term)
        if (at !== -1 && (index === -1 || at < index)) { index = at; exact = term === query }
      }
      if (index === -1) continue
      const score = (entry.type === 'chapter' ? 120 : entry.type === 'heading' ? 75 : entry.type === 'note' || entry.type === 'index' ? 5 : 25) + (exact ? 8 : 0) + (index === 0 ? 12 : 0)
      results.push({ chapter: entry.chapter, id: entry.id, text: entry.text, original: entry.original, type: entry.type, page: entry.page, score })
    }
    results.sort((a, b) => b.score - a.score)
    self.postMessage({ type: 'results', id: message.id, results: results.slice(0, 50), total: results.length })
  }
}
