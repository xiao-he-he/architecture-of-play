import { useEffect, useState } from 'react'
import { ArrowRight, ArrowUpRight, Check, ChevronDown, ChevronRight, ListCollapse } from 'lucide-react'
import type { Book, ReadingPosition } from '../types'
import { printedPage, readLink } from '../lib'

const groups = [
  { name: '基础与方法', number: 'I', english: 'Foundations & methods' },
  { name: '空间与体验', number: 'II', english: 'Space & experience' },
  { name: '叙事与系统', number: 'III', english: 'Narrative & systems' },
]

export default function ContentsPage({ book, readings }: { book: Book; readings: Record<string, ReadingPosition> }) {
  const [expanded, setExpanded] = useState<string[]>([])
  const [depth, setDepth] = useState(false)
  const chapters = book.chapters.filter(c => c.number)
  useEffect(() => { document.title = '全书目录 · 建筑视角下的关卡设计'; window.scrollTo(0, 0) }, [])
  const toggle = (id: string) => setExpanded(prev => prev.includes(id) ? prev.filter(c => c !== id) : [...prev, id])
  return <main className="reader-main contents-main" id="main-content" tabIndex={-1}><div className="contents-page">
    <div className="contents-heading"><span className="eyebrow">TABLE OF CONTENTS</span><h1>全书目录<span>13 章 · 由浅入深，亦可随处翻阅。</span></h1><p>建筑视角下的关卡设计 <i /> Christopher W. Totten</p></div>
    <div className="contents-toolbar"><div className="contents-depth"><button aria-pressed={!depth} onClick={() => setDepth(false)}>章节与小节</button><span>/</span><button aria-pressed={depth} onClick={() => setDepth(true)}>完整层级</button></div><button className="expand-all" onClick={() => setExpanded(expanded.length ? [] : chapters.map(c => c.id))}><ListCollapse size={14} />{expanded.length ? '折叠全部' : '展开全部'}</button></div>
    <section className="preface-contents"><div className="contents-part-label"><span>卷首</span><small>BEFORE YOU BEGIN</small></div><div>{book.chapters.filter(c => c.group === '卷首').map(c => <a href={readLink(c.id)} key={c.id}><strong>{c.title}</strong><span>{c.english}</span><i /><small>{printedPage(c.startPage)}</small><ArrowUpRight size={12} /></a>)}</div></section>
    {groups.map(group => <section className="contents-part" key={group.number}><div className="contents-part-heading"><span className="contents-part-roman">{group.number}</span><h2>{group.name}<small>{group.english}</small></h2><span>{chapters.filter(c => c.group === group.name).length} CHAPTERS</span></div>{chapters.filter(c => c.group === group.name).map(c => {
      const open = expanded.includes(c.id)
      const progress = readings[c.id]?.progress || 0
      return <div className="contents-chapter" key={c.id}><div className="contents-chapter-row"><span className="contents-chapter-number">{String(c.number).padStart(2, '0')}</span><a className="contents-chapter-name" href={readLink(c.id)}><h3>{c.title}</h3><span>{c.english}</span></a><div className="contents-chapter-meta">{progress > .01 && <span className="chapter-read-status">{progress > .97 ? <><Check size={11} /> 已读</> : `已读 ${Math.round(progress * 100)}%`}</span>}<small>{c.minutes} 分钟</small><span className="contents-page-number">{printedPage(c.startPage)}</span></div><button className="contents-expand" aria-expanded={open} aria-label={`${open ? '折叠' : '展开'}${c.title}`} onClick={() => toggle(c.id)}>{open ? <ChevronDown size={17} /> : <ChevronRight size={17} />}</button></div>{open && <nav className="contents-subsections" aria-label={`${c.title}的分节目录`}>{c.headings.filter(h => h.level <= (depth ? 4 : 2)).map(h => <a className={`contents-subsection sub-level-${h.level}`} href={readLink(c.id, h.id)} key={h.id}><span>{h.zh || h.text}{h.zh && <small>{h.text}</small>}</span><i /><span className="subsection-page">{printedPage(h.page)}</span></a>)}</nav>}</div>
    })}</section>)}
    <section className="preface-contents afterword-contents"><div className="contents-part-label"><span>卷末</span><small>AFTER READING</small></div><div>{book.chapters.filter(c => c.group === '卷末').map(c => <a href={readLink(c.id)} key={c.id}><strong>{c.title}</strong><span>{c.english}</span><i /><small>{printedPage(c.startPage)}</small><ArrowUpRight size={12} /></a>)}</div></section>
    <footer className="contents-footer"><p>目录右侧为原书印刷页码。点击章名开始阅读，展开箭头查看小节。</p><a className="primary-link" href={readLink('chapter-01')}>从第一章开始 <ArrowRight size={15} /></a></footer>
  </div></main>
}
