import type { Chapter, Preferences, Route } from './types'

export const base = import.meta.env.BASE_URL
export const bookAsset = (path: string) => `${base}book/${path}`
const chapterCache = new Map<string, Promise<Chapter>>()

export function loadChapter(id: string, language: 'zh' | 'en' = 'zh') {
  const key = `${language}/${id}`
  if (!chapterCache.has(key)) {
    const pending = fetch(bookAsset(`${language === 'en' ? 'en/' : ''}${id}.json`)).then(r => {
      if (!r.ok) throw new Error('章节暂时无法打开，请重试。')
      return r.json() as Promise<Chapter>
    }).catch(error => {
      chapterCache.delete(key)
      throw error
    })
    chapterCache.set(key, pending)
  }
  return chapterCache.get(key)!
}

export function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`aop-${key}`)
    return raw ? JSON.parse(raw) as T : fallback
  } catch {
    return fallback
  }
}

export function store(key: string, value: unknown) {
  try { localStorage.setItem(`aop-${key}`, JSON.stringify(value)) } catch { /* Reading remains available when storage is disabled. */ }
}

export function initialPreferences(): Preferences {
  const p = readStorage<Partial<Preferences>>('preferences', {})
  return {
    theme: p.theme === 'light' || p.theme === 'dark' ? p.theme : (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
    fontSize: [18, 20, 22].includes(p.fontSize ?? 0) ? p.fontSize! : 20,
    focus: p.focus ?? false,
    language: p.language === 'en' ? 'en' : 'zh',
  }
}

export function parseRoute(): Route {
  const [path, query] = location.hash.replace(/^#\/?/, '').split('?')
  const segments = path.split('/')
  return {
    page: !segments[0] || segments[0] === 'book' ? 'book' : segments[0] === 'contents' ? 'contents' : 'read',
    chapter: segments[0] === 'read' && segments[1] ? segments[1] : 'chapter-01',
    block: segments[2] || '',
    find: new URLSearchParams(query || '').get('find') || '',
  }
}

export function readLink(id: string, block = '', find = '') {
  return `#/read/${id}${block ? `/${block}` : ''}${find ? `?find=${encodeURIComponent(find)}` : ''}`
}

export function printedPage(page: number) {
  return page > 46 ? `${page - 46}` : roman(page).toLowerCase()
}

export function roman(number: number) {
  const values: [number, string][] = [[100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]
  let value = number
  let result = ''
  for (const [n, symbol] of values) while (value >= n) { result += symbol; value -= n }
  return result
}

export function chapterLabel(number: number | null) {
  return number ? `第${['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二', '十三'][number]}章` : ''
}

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

export function inlineHtml(html: string, find = '') {
  let result = html.split(/(<[^>]+>)/g).map(part => {
    if (part.startsWith('<')) return part
    return part
      .replace(/\b(Chapters?)\s+(1[0-3]|[1-9])\b/g, (match, _label, number) => `<a class="cross-reference" href="#/read/chapter-${String(number).padStart(2, '0')}">${match}</a>`)
      .replace(/第\s*(十三|十二|十一|十|[一二三四五六七八九]|1[0-3]|[1-9])\s*章/g, (match, number: string) => {
        const numerals = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二', '十三']
        const value = /^\d+$/.test(number) ? Number(number) : numerals.indexOf(number)
        return `<a class="cross-reference" href="#/read/chapter-${String(value).padStart(2, '0')}">${match}</a>`
      })
  }).join('')
  if (find) {
    const escaped = find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    result = result.split(/(<[^>]+>)/g).map(p => p.startsWith('<') ? p : p.replace(new RegExp(escaped, 'gi'), m => `<mark>${m}</mark>`)).join('')
  }
  return result.replace(/<sup data-note="(\d+)">(\d+)<\/sup>/g, '<button class="note-ref" data-note="$1" aria-label="查看注释 $1">$2</button>')
}
