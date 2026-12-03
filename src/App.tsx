import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { Bookmark as BookmarkIcon, BookOpen, Check, Menu, MessageSquareText, Moon, PanelLeftClose, PanelLeftOpen, Search, Sun, Type } from 'lucide-react'
import type { Block, Book, Bookmark, ReadingPosition } from './types'
import { bookAsset, initialPreferences, loadChapter, parseRoute, readStorage, store } from './lib'
import Sidebar from './components/Sidebar'
import Reader from './components/Reader'
import Dialog from './components/Dialog'
import BookPage from './components/BookPage'
import ContentsPage from './components/ContentsPage'
import BookmarksDialog from './components/BookmarksDialog'
import { useReadingNotes, type NotesRequest } from './notes'

const SearchDialog = lazy(() => import('./components/SearchDialog'))
const NotesDialog = lazy(() => import('./components/NotesDialog'))

function BookMark() {
  return <svg className="brand-mark" width="29" height="29" viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M3.5 28.5v-25h25v25h-25Z M3.5 15.5h13v-12m0 25v-13h12M3.5 22h5m15 6.5v-6" stroke="currentColor" strokeWidth="1.4" /><path d="M10 15.5a6.5 6.5 0 0 0 6.5-6.5m0 13a6.5 6.5 0 0 0 6.5-6.5" stroke="currentColor" strokeWidth=".65" /></svg>
}

export default function App() {
  const [book, setBook] = useState<Book | null>(null)
  const [error, setError] = useState('')
  const [route, setRoute] = useState(parseRoute)
  const [preferences, setPreferences] = useState(initialPreferences)
  const [readings, setReadings] = useState<Record<string, ReadingPosition>>(() => readStorage('readings', {}))
  const [bookmarks, setBookmarks] = useState<Bookmark[]>(() => readStorage('bookmarks', []))
  const [mobileOpen, setMobileOpen] = useState(false)
  const [active, setActive] = useState('')
  const [settings, setSettings] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [bookmarksOpen, setBookmarksOpen] = useState(false)
  const [toast, setToast] = useState('')
  const readingNotes = useReadingNotes()
  const [notesRequest, setNotesRequest] = useState<NotesRequest | null>(null)
  const [sharedNotesRevision, setSharedNotesRevision] = useState(0)
  useEffect(() => {
    fetch(bookAsset('manifest.json')).then(r => {
      if (!r.ok) throw new Error('无法载入书籍内容')
      return r.json()
    }).then(setBook).catch(e => setError(e.message))
    const change = () => { setRoute(parseRoute()); setMobileOpen(false) }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  useEffect(() => {
    document.documentElement.dataset.theme = preferences.theme
    store('preferences', preferences)
  }, [preferences])
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        if (document.querySelector('.reading-notes-dialog[open]')) return
        setSearchOpen(open => !open)
        setSettings(false)
        setBookmarksOpen(false)
        setMobileOpen(false)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  useEffect(() => {
    if (!toast) return
    const timeout = setTimeout(() => setToast(''), 2600)
    return () => clearTimeout(timeout)
  }, [toast])
  const closeSidebar = useCallback(() => setMobileOpen(false), [])
  const onProgress = useCallback((id: string, position: ReadingPosition) => {
    setReadings(previous => {
      const next = { ...previous, [id]: position }
      store('readings', next)
      store('last-read', id)
      return next
    })
  }, [])
  const onBookmark = (block: Block) => {
    const existing = bookmarks.find(b => b.chapter === route.chapter && b.block === block.id)
    if (existing) { setToast('这一处已经存入书签'); return }
    const next = [{ id: crypto.randomUUID(), chapter: route.chapter, block: block.id, text: block.text.slice(0, 180), page: block.page, created: Date.now() }, ...bookmarks]
    setBookmarks(next)
    store('bookmarks', next)
    setToast('已保存当前阅读位置')
  }
  const newNote = () => {
    const chapterId = route.page === 'read' ? route.chapter : readStorage<string>('last-read', 'chapter-01')
    const validId = book?.chapters.some(c => c.id === chapterId) ? chapterId : 'chapter-01'
    void loadChapter(validId, preferences.language).then(chapter => {
      const block = chapter.blocks.find(b => b.id === readings[validId]?.block) || chapter.blocks[0]
      setNotesRequest({ chapter: validId, draft: { chapter: validId, block: block.id, page: block.page, language: preferences.language, quote: '' } })
    }).catch(() => setToast('暂时无法打开笔记对应的章节，请重试。'))
  }
  if (!book) return <div className="app-loading"><BookMark /><span className="eyebrow">THE ARCHITECTURE OF PLAY</span><p>{error || '一本关于空间，也关于体验的书。'}</p>{error ? <button onClick={() => location.reload()}>重新载入</button> : <div className="loading-rule" />}</div>
  const current = route.page === 'read' ? book.chapters.find(c => c.id === route.chapter) : undefined
  const lastRead = readStorage<string>('last-read', 'chapter-01')
  const validLastRead = book.chapters.some(c => c.id === lastRead) ? lastRead : 'chapter-01'
  return <div className={`app ${preferences.focus && route.page === 'read' ? 'focus-mode' : ''}`}>
    <a href="#main-content" className="skip-link" onClick={event => { event.preventDefault(); document.getElementById('main-content')?.focus() }}>跳转到正文</a>
    <header className="site-header">
      <div className="header-brand"><button className="icon-button mobile-menu" aria-label="打开全书目录" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)}><Menu size={20} /></button><a href="#/book" className="brand"><BookMark /><span>空间与关卡<small>THE ARCHITECTURE OF PLAY</small></span></a></div>
      <nav className="global-nav" aria-label="主导航"><a href="#/book" className={route.page === 'book' ? 'active' : ''} aria-current={route.page === 'book' ? 'page' : undefined}>书籍导读</a><a href="#/contents" className={route.page === 'contents' ? 'active' : ''} aria-current={route.page === 'contents' ? 'page' : undefined}>全书目录</a><a href={`#/read/${validLastRead}`} className={route.page === 'read' ? 'active' : ''} aria-current={route.page === 'read' ? 'page' : undefined}>阅读正文</a></nav>
      <div className="header-actions"><button className="header-search" aria-label="搜索全书 Ctrl K" aria-keyshortcuts="Control+k Meta+k" onClick={() => setSearchOpen(true)}><Search size={15} /><span>搜索全书</span><kbd>Ctrl K</kbd></button><span className="header-separator" /><button className="icon-button" aria-label="阅读笔记" title="阅读笔记" onClick={() => setNotesRequest({ chapter: route.page === 'read' ? route.chapter : '' })}><MessageSquareText size={17} /></button><button className="icon-button header-bookmarks" aria-label="我的书签" title="我的书签" onClick={() => setBookmarksOpen(true)}><BookmarkIcon size={17} /></button><button className="icon-button" title="阅读设置" aria-label="阅读设置" onClick={() => setSettings(true)}><Type size={18} /></button><button className="icon-button" aria-label={preferences.theme === 'dark' ? '切换浅色模式' : '切换深色模式'} onClick={() => setPreferences(p => ({ ...p, theme: p.theme === 'dark' ? 'light' : 'dark' }))}>{preferences.theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>{route.page === 'read' && <button className="icon-button desktop-focus" title={preferences.focus ? '显示目录' : '专注阅读'} aria-label={preferences.focus ? '显示目录' : '专注阅读'} onClick={() => setPreferences(p => ({ ...p, focus: !p.focus }))}>{preferences.focus ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}</button>}</div>
    </header>
    <Sidebar book={book} current={current} active={active} mobileOpen={mobileOpen} onClose={closeSidebar} readings={readings} />
    {route.page === 'book' ? <BookPage book={book} readings={readings} /> : route.page === 'contents' ? <ContentsPage book={book} readings={readings} /> : <Reader book={book} route={route} preferences={preferences} readings={readings} onProgress={onProgress} onActiveHeading={setActive} onBookmark={onBookmark} onLanguage={language => setPreferences(p => ({ ...p, language }))} isBookmarked={bookmarks.some(b => b.chapter === route.chapter && b.block === readings[route.chapter]?.block)} readingNotes={readingNotes.notes} sharedNotesRevision={sharedNotesRevision} onOpenNotes={setNotesRequest} />}
    {notesRequest && <Suspense fallback={null}><NotesDialog key={notesRequest.draft ? `${notesRequest.draft.chapter}-${notesRequest.draft.block}-${notesRequest.draft.quote}` : 'notes-list'} book={book} request={notesRequest} notes={readingNotes.notes} storageError={readingNotes.error} mutate={readingNotes.mutate} onClose={() => setNotesRequest(null)} onNew={newNote} onSharedChange={() => setSharedNotesRevision(n => n + 1)} /></Suspense>}
    {searchOpen && <Suspense fallback={null}><SearchDialog book={book} onClose={() => setSearchOpen(false)} /></Suspense>}
    {bookmarksOpen && <BookmarksDialog book={book} bookmarks={bookmarks} onClose={() => setBookmarksOpen(false)} onDelete={id => { const next = bookmarks.filter(b => b.id !== id); setBookmarks(next); store('bookmarks', next) }} onSaveCurrent={route.page === 'read' ? () => { loadChapter(route.chapter, preferences.language).then(c => { const block = c.blocks.find(b => b.id === readings[route.chapter]?.block) || c.blocks[0]; if (block) onBookmark(block) }) } : undefined} />}
    {settings && <Dialog title="阅读设置" onClose={() => setSettings(false)} className="settings-dialog">
      <p className="settings-intro">按自己的节奏，调整这一页。</p>
      <div className="setting-row"><span>正文字号</span><div className="segmented-controls">{[18, 20, 22].map((size, i) => <button onClick={() => setPreferences(p => ({ ...p, fontSize: size }))} aria-pressed={preferences.fontSize === size} key={size}><span style={{ fontSize: `${14 + i * 2}px` }}>Aa</span><small>{['小', '标准', '大'][i]}</small></button>)}</div></div>
      <div className="setting-row"><span>阅读主题</span><div className="theme-controls">{(['light', 'dark'] as const).map(theme => <button onClick={() => setPreferences(p => ({ ...p, theme }))} aria-pressed={preferences.theme === theme} key={theme}>{theme === 'light' ? <Sun size={16} /> : <Moon size={16} />}{theme === 'light' ? '纸白' : '夜读'}{preferences.theme === theme && <Check size={13} />}</button>)}</div></div>
      <div className="setting-row"><span>正文语言</span><div className="theme-controls" role="group" aria-label="正文语言设置">{(['zh', 'en'] as const).map(language => <button key={language} onClick={() => setPreferences(p => ({ ...p, language }))} aria-pressed={preferences.language === language}>{language === 'zh' ? '中文译文' : 'English'}{preferences.language === language && <Check size={13} />}</button>)}</div></div>
      <label className="setting-row focus-setting"><span><BookOpen size={16} /> 专注阅读<small>收起两侧目录，保留正文。</small></span><input type="checkbox" checked={preferences.focus} onChange={e => setPreferences(p => ({ ...p, focus: e.target.checked }))} /></label>
      <p className="settings-footnote">阅读位置、语言、字号和主题保存在当前浏览器。</p>
    </Dialog>}
    {toast && <div className="toast" role="status"><Check size={15} />{toast}</div>}
  </div>
}
