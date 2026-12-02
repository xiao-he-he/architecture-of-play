import { useEffect, useState } from 'react'
import { ArrowUpRight, ChevronDown, ChevronRight, ListCollapse, X } from 'lucide-react'
import type { Book, ChapterMeta, ReadingPosition } from '../types'
import { readLink, chapterLabel } from '../lib'

export default function Sidebar({ book, current, active, mobileOpen, onClose, readings }: {
  book: Book
  current: ChapterMeta | undefined
  active: string
  mobileOpen: boolean
  onClose: () => void
  readings: Record<string, ReadingPosition>
}) {
  const [expanded, setExpanded] = useState<string[]>([current?.id || 'chapter-01'])
  useEffect(() => {
    if (current) setExpanded(previous => previous.includes(current.id) ? previous : [...previous, current.id])
  }, [current])
  useEffect(() => {
    if (!mobileOpen) return
    const before = document.activeElement as HTMLElement | null
    const el = document.getElementById('book-sidebar')!
    const first = el.querySelector<HTMLElement>('button, a')!
    first.focus()
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
      if (event.key === 'Tab') {
        const buttons = Array.from(el.querySelectorAll<HTMLElement>('a, button')).filter(e => e.getClientRects().length)
        if (event.shiftKey && document.activeElement === buttons[0]) { event.preventDefault(); buttons.at(-1)?.focus() }
        else if (!event.shiftKey && document.activeElement === buttons.at(-1)) { event.preventDefault(); buttons[0]?.focus() }
      }
    }
    document.addEventListener('keydown', key)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = overflow; before?.focus({ preventScroll: true }) }
  }, [mobileOpen, onClose])
  const chapters = book.chapters.filter(c => c.number)
  const progress = chapters.reduce((sum, c) => sum + c.words * (readings[c.id]?.progress || 0), 0) / chapters.reduce((sum, c) => sum + c.words, 0)
  const toggle = (id: string) => setExpanded(p => p.includes(id) ? p.filter(c => c !== id) : [...p, id])
  return <>
    {mobileOpen && <div className="sidebar-scrim" onClick={onClose} aria-hidden="true" />}
    <aside className={`sidebar ${mobileOpen ? 'is-open' : ''}`} id="book-sidebar" aria-label="全书章节目录" role={mobileOpen ? 'dialog' : undefined} aria-modal={mobileOpen || undefined}>
      <div className="sidebar-book">
        <div className="sidebar-edition"><span>数字阅读版</span><span>第二版 / 2019</span></div>
        <a className="sidebar-book-title" href="#/book" onClick={onClose}>建筑视角下的<br />关卡设计<span className="book-title-dot">.</span></a>
        <p>Christopher W. Totten</p>
        <button className="icon-button mobile-sidebar-close" aria-label="关闭目录" onClick={onClose}><X size={19} /></button>
      </div>
      <div className="sidebar-heading"><a href="#/contents" onClick={onClose}>全书目录 <ArrowUpRight size={12} /></a><button className="icon-button small" onClick={() => setExpanded(expanded.length ? [] : chapters.map(c => c.id))} aria-label={expanded.length ? '折叠全部章节' : '展开全部章节'} title="展开 / 折叠全部"><ListCollapse size={15} /></button></div>
      <nav className="chapter-nav">
        <a className={`chapter-link intro-link ${current?.id === 'introduction' ? 'active' : ''}`} aria-current={current?.id === 'introduction' ? 'page' : undefined} href={readLink('introduction')} onClick={onClose}><span className="chapter-number">—</span><span>引言<span className="intro-english">Introduction</span></span></a>
        {['基础与方法', '空间与体验', '叙事与系统'].map((group, gi) => <div className="chapter-group" key={group}>
          <div className="chapter-group-label"><span>{['I', 'II', 'III'][gi]}</span>{group}</div>
          {chapters.filter(c => c.group === group).map(chapter => {
            const selected = current?.id === chapter.id
            const isExpanded = expanded.includes(chapter.id)
            const headings = chapter.headings.filter(h => h.level === 2)
            return <div className={`chapter-entry ${selected ? 'selected' : ''}`} key={chapter.id}>
              <div className="chapter-row">
                <a className={`chapter-link ${selected ? 'active' : ''}`} href={readLink(chapter.id)} aria-current={selected ? 'page' : undefined} onClick={onClose} title={chapter.english}>
                  <span className="chapter-number">{String(chapter.number).padStart(2, '0')}</span><span>{chapter.title}</span>
                  {readings[chapter.id]?.progress > 0.97 && <span className="read-dot" title="已读完" />}
                </a>
                {headings.length > 0 && <button className="chapter-expand" onClick={() => toggle(chapter.id)} aria-label={`${isExpanded ? '折叠' : '展开'}${chapterLabel(chapter.number)}`} aria-expanded={isExpanded}>{isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}</button>}
              </div>
              {isExpanded && headings.length > 0 && <div className="chapter-sections">
                {headings.map(heading => <a href={readLink(chapter.id, heading.id)} key={heading.id} className={selected && heading.id === active ? 'active' : ''} aria-current={selected && heading.id === active ? 'location' : undefined} onClick={onClose}>{heading.zh || heading.text}</a>)}
              </div>}
            </div>
          })}
        </div>)}
        <div className="sidebar-appendix">{book.chapters.filter(c => !c.number && c.id !== 'introduction').map(c => <a href={readLink(c.id)} className={current?.id === c.id ? 'active' : ''} onClick={onClose} key={c.id}>{c.title}</a>)}</div>
      </nav>
      <div className="sidebar-bottom">
        <div><span>全书阅读进度</span><span className="tabular">{Math.round(progress * 100)}<small>%</small></span></div>
        <div className="book-progress"><span style={{ width: `${progress * 100}%` }} /></div>
        <p>13 章 · {book.translation ? `${Math.round(book.translation.characters / 10000)} 万字中文` : `${Math.round(book.stats.words / 10000)} 万词`} · 在此慢慢读</p>
      </div>
    </aside>
  </>
}
