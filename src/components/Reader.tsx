import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, Bookmark, Check, ChevronRight, List, Maximize2, X } from 'lucide-react'
import type { Block, Book, Chapter, Preferences, ReadingPosition, Route } from '../types'
import { bookAsset, chapterLabel, escapeHtml, inlineHtml, loadChapter, printedPage, readLink } from '../lib'
import Dialog from './Dialog'
import ReaderNotes from './ReaderNotes'
import type { NotesRequest, ReadingNote } from '../notes'

type Props = {
  book: Book
  route: Route
  preferences: Preferences
  readings: Record<string, ReadingPosition>
  onProgress: (id: string, position: ReadingPosition) => void
  onActiveHeading: (id: string) => void
  onBookmark: (block: Block) => void
  onLanguage: (language: 'zh' | 'en') => void
  isBookmarked: boolean
  readingNotes: ReadingNote[]
  sharedNotesRevision: number
  onOpenNotes: (request: NotesRequest) => void
}

export default function Reader({ book, route, preferences, readings, onProgress, onActiveHeading, onBookmark, onLanguage, isBookmarked, readingNotes, sharedNotesRevision, onOpenNotes }: Props) {
  const [chapter, setChapter] = useState<Chapter | null>(null)
  const [error, setError] = useState('')
  const [active, setActive] = useState('')
  const [progress, setProgress] = useState(0)
  const [sourcePage, setSourcePage] = useState(0)
  const [zoom, setZoom] = useState<Block | null>(null)
  const [note, setNote] = useState<{ number: string; html: string } | null>(null)
  const [outlineOpen, setOutlineOpen] = useState(false)
  const articleRef = useRef<HTMLElement>(null)
  const currentBlock = useRef<Block | null>(null)
  const callbacks = useRef({ onProgress, onActiveHeading })
  callbacks.current = { onProgress, onActiveHeading }
  const readingsRef = useRef(readings)
  readingsRef.current = readings
  const restored = useRef(false)
  const loadedIdentity = useRef({ chapter: '', language: preferences.language })
  const languagePosition = useRef<{ block: string; offset: number } | null>(null)

  useEffect(() => {
    let canceled = false
    if (loadedIdentity.current.chapter === route.chapter && loadedIdentity.current.language !== preferences.language) {
      const block = currentBlock.current
      const el = block ? document.getElementById(block.id) : null
      languagePosition.current = block ? { block: block.id, offset: el ? Math.round(105 - el.getBoundingClientRect().top) : 0 } : null
    } else languagePosition.current = null
    loadedIdentity.current = { chapter: route.chapter, language: preferences.language }
    restored.current = false
    setError('')
    setChapter(null)
    setActive('')
    setProgress(0)
    setOutlineOpen(false)
    setZoom(null)
    setNote(null)
    currentBlock.current = null
    window.scrollTo(0, 0)
    loadChapter(route.chapter, preferences.language).then(data => {
      if (canceled) return
      setChapter(data)
      setSourcePage(data.meta.startPage)
      document.title = `${data.meta.title} · 建筑视角下的关卡设计`
    }).catch(e => { if (!canceled) setError(e.message) })
    return () => { canceled = true }
  }, [route.chapter, preferences.language])

  useEffect(() => {
    if (!chapter) return
    let canceled = false
    // Font metrics must settle before restoring the paragraph's position.
    const ready = async () => {
      await document.fonts.ready
      if (canceled) return
      const target = languagePosition.current?.block || route.block || readingsRef.current[route.chapter]?.block
      const position = languagePosition.current?.offset ?? (route.block ? 0 : (readingsRef.current[route.chapter]?.offset || 0))
      requestAnimationFrame(() => {
        if (canceled) return
        const element = target ? document.getElementById(target) : null
        if (element) {
          const details = element.closest('details')
          if (details) details.open = true
          window.scrollTo({ top: window.scrollY + element.getBoundingClientRect().top - 105 + position, behavior: 'instant' })
          if (route.block) {
            element.classList.remove('located')
            void element.offsetWidth
            element.classList.add('located')
          }
        } else window.scrollTo(0, 0)
        restored.current = true
        languagePosition.current = null
        window.dispatchEvent(new Event('scroll'))
      })
    }
    ready()
    return () => { canceled = true }
  }, [chapter, route.block, route.chapter])

  useEffect(() => {
    if (!chapter || !articleRef.current) return
    const article = articleRef.current
    const headingEls = Array.from(article.querySelectorAll<HTMLElement>('.level-2[data-heading], details[data-heading]'))
    const allBlockEls = Array.from(article.querySelectorAll<HTMLElement>('[data-block]'))
    let blockEls = allBlockEls.filter(el => el.getClientRects().length > 0)
    const blockMap = new Map(chapter.blocks.map(b => [b.id, b]))
    let frame = 0
    let timer = 0
    let lastPosition: ReadingPosition | undefined
    let lastActive = ''
    const persist = () => {
      if (lastPosition) callbacks.current.onProgress(chapter.meta.id, lastPosition)
    }
    const update = () => {
      frame = 0
      if (!restored.current) return
      const articleTop = window.scrollY + article.getBoundingClientRect().top
      const articleBottom = articleTop + article.offsetHeight
      const value = Math.max(0, Math.min(1, (window.scrollY + window.innerHeight - articleTop) / Math.max(1, articleBottom - articleTop)))
      setProgress(value)
      let activeId = ''
      for (const el of headingEls) if (el.getBoundingClientRect().top < 180) activeId = el.id
      if (activeId !== lastActive) {
        lastActive = activeId
        setActive(activeId)
        callbacks.current.onActiveHeading(activeId)
      }
      // Binary search avoids measuring every paragraph during scrolling.
      let lo = 0, hi = blockEls.length - 1, index = 0
      while (lo <= hi) {
        const mid = (lo + hi) >> 1
        if (blockEls[mid].getBoundingClientRect().top <= 130) { index = mid; lo = mid + 1 } else hi = mid - 1
      }
      const el = blockEls[index]
      const block = el ? blockMap.get(el.id) : chapter.blocks[0]
      if (block) {
        currentBlock.current = block
        setSourcePage(block.page)
        lastPosition = { progress: value, block: block.id, offset: el ? Math.round(105 - el.getBoundingClientRect().top) : 0, page: block.page, updated: Date.now() }
        window.clearTimeout(timer)
        timer = window.setTimeout(persist, 350)
      }
    }
    const scroll = () => { if (!frame) frame = requestAnimationFrame(update) }
    const toggle = () => { blockEls = allBlockEls.filter(el => el.getClientRects().length > 0); scroll() }
    article.addEventListener('toggle', toggle, true)
    window.addEventListener('scroll', scroll, { passive: true })
    window.addEventListener('resize', scroll)
    window.addEventListener('pagehide', persist)
    update()
    return () => {
      window.removeEventListener('scroll', scroll)
      window.removeEventListener('resize', scroll)
      window.removeEventListener('pagehide', persist)
      article.removeEventListener('toggle', toggle, true)
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      persist()
    }
  }, [chapter])

  const showNote = (event: MouseEvent) => {
    const trigger = (event.target as HTMLElement).closest<HTMLElement>('[data-note]')
    if (!trigger || !chapter) return
    const number = trigger.dataset.note!
    const matching = chapter.blocks.find(b => b.type === 'note' && new RegExp(`^${number}[.)、．]\\s*`).test(b.text))
    setNote({ number, html: matching?.html || '请参阅本章末的注释与参考资料。' })
  }

  if (error) return <main className="reader-main"><div className="reading-error"><span className="eyebrow">READING ROOM</span><h1>这一页暂时没能打开。</h1><p>{error}</p><a href="#/contents" className="text-link">返回全书目录 <ArrowRight size={16} /></a></div></main>
  if (!chapter) return <main className="reader-main"><div className="reader-loading"><span className="eyebrow">OPENING THE BOOK</span><p>正在打开这一章…</p><div className="loading-rule" /></div></main>

  const { meta, blocks } = chapter
  const contentLanguage = chapter.language === 'en' ? 'en' : 'zh-CN'
  const headings = meta.headings.filter(h => h.level === 2)
  const idx = book.chapters.findIndex(c => c.id === meta.id)
  const previous = book.chapters[idx - 1]
  const next = book.chapters[idx + 1]
  const firstPara = blocks.find(b => b.type === 'p')?.id

  const renderBlock = (block: Block) => {
    const common = { id: block.id, 'data-block': true, 'data-page': block.page }
    const content = { __html: inlineHtml(block.html || escapeHtml(block.text), route.find) }
    if (block.type === 'heading') {
      const Tag = block.level === 2 ? 'h2' : block.level === 3 ? 'h3' : 'h4'
      return <div className={`section-heading level-${block.level}`} {...common} data-heading={true} key={block.id}>
        {contentLanguage === 'en' && <span className="section-translation">{meta.headings.find(h => h.id === block.id)?.zh || block.zh}</span>}
        <Tag><a href={readLink(meta.id, block.id)}>{block.text}</a></Tag>
      </div>
    }
    if (block.type === 'figure') return <figure {...common} key={block.id} className="book-figure">
      <button className="figure-button" onClick={() => setZoom(block)} aria-label={`放大图片：${block.label || `原书第 ${printedPage(block.page)} 页插图`}`}>
        <img src={bookAsset(block.src!)} alt={block.text || `原书第 ${printedPage(block.page)} 页插图`} width={block.width} height={block.height} style={{ width: Math.min(block.width || 720, 560 * (block.width || 720) / (block.height || 560)), aspectRatio: `${block.width || 720} / ${block.height || 560}` }} loading="lazy" decoding="async" />
        <span className="figure-zoom"><Maximize2 size={15} /></span>
      </button>
      {(block.text || block.label) && <figcaption><span className="figure-label">{(block.label || '').replace('FIGURE', '图').replace('TABLE', '表')}</span><span>{block.label ? block.text.slice(block.label.length).trim() : block.text}</span><a className="figure-source" href={`${bookAsset('original.pdf')}#page=${block.page}`} target="_blank" rel="noreferrer" aria-label={`p. ${printedPage(block.page)}，查看原书第 ${printedPage(block.page)} 页`}>p. {printedPage(block.page)} <ArrowUpRight size={10} /></a></figcaption>}
    </figure>
    if (block.type === 'quote') return <blockquote {...common} key={block.id} dangerouslySetInnerHTML={content} />
    if (block.type === 'attribution') return <p {...common} key={block.id} className="quote-attribution" dangerouslySetInnerHTML={content} />
    if (block.type === 'li') {
      const marker = block.text.match(/^(\d+)[.)]\s*/)?.[1] || '·'
      const value = inlineHtml(block.html || escapeHtml(block.text), route.find).replace(/^(?:<strong>)?\d+[.)]\s*/, '').replace(/^[•▪◾]\s*/, '')
      return <li {...common} key={block.id} className="book-list-item"><span className="list-marker" aria-hidden="true">{marker === '·' ? '·' : marker.padStart(2, '0')}</span><p dangerouslySetInnerHTML={{ __html: value }} /></li>
    }
    if (block.type === 'note') return <p {...common} key={block.id} className="endnote" dangerouslySetInnerHTML={content} />
    if (block.type === 'table') return <figure {...common} key={block.id} className="book-table"><figcaption><span>{block.label?.replace('TABLE', '表')}</span>{block.text}</figcaption><div className="table-scroll" tabIndex={0} role="region" aria-label={block.text}><table><thead><tr>{block.headers?.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{block.rows?.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody></table></div></figure>
    if (block.type === 'caption') return <p {...common} key={block.id} className="standalone-caption" dangerouslySetInnerHTML={content} />
    return <p {...common} key={block.id} className={`${block.id === firstPara ? 'opening-paragraph' : ''} ${block.type === 'index' ? 'index-entry' : ''}`} dangerouslySetInnerHTML={content} />
  }

  const body: React.ReactNode[] = []
  for (let bi = 0; bi < blocks.length; bi++) {
    const block = blocks[bi]
    if (block.type === 'p') {
      const segments = [block]
      const illustrations: Block[] = []
      let last = bi
      while (last + 1 < blocks.length) {
        let after = last + 1
        while (after < blocks.length && blocks[after].type === 'figure') after++
        if (after === last + 1 || after >= blocks.length || blocks[after].continuationOf !== blocks[last].id) break
        illustrations.push(...blocks.slice(last + 1, after))
        segments.push(blocks[after])
        last = after
      }
      if (segments.length > 1) {
        body.push(<p key={block.id} id={block.id} data-block data-page={block.page} className={block.id === firstPara ? 'opening-paragraph' : ''}>
          <span dangerouslySetInnerHTML={{ __html: inlineHtml(block.html || escapeHtml(block.text), route.find) }} />
          {segments.slice(1).map(segment => <span key={segment.id} id={segment.id} data-block data-page={segment.page} className="paragraph-continuation" dangerouslySetInnerHTML={{ __html: `${contentLanguage === 'en' ? ' ' : ''}${inlineHtml(segment.html || escapeHtml(segment.text), route.find)}` }} />)}
        </p>)
        body.push(...illustrations.map(renderBlock))
        bi = last
      } else body.push(renderBlock(block))
    } else if (block.type === 'heading' && /^endnotes$/i.test(block.originalText || block.text)) {
      const notes: Block[] = []
      while (bi + 1 < blocks.length && blocks[bi + 1].type !== 'heading') notes.push(blocks[++bi])
      body.push(<details className="endnotes-section" key={block.id} id={block.id} data-heading data-block data-page={block.page}>
        <summary><span><span className="eyebrow">NOTES & REFERENCES</span><strong>注释与参考资料</strong></span><span className="notes-count">{notes.filter(b => b.type === 'note').length} 条 <ChevronRight size={16} /></span></summary>
        <div className="endnotes-body">{notes.map(renderBlock)}</div>
      </details>)
    } else if (block.type === 'li') {
      const items = [block]
      while (bi + 1 < blocks.length && blocks[bi + 1].type === 'li') items.push(blocks[++bi])
      const List = /^\d+[.)]/.test(block.text) ? 'ol' : 'ul'
      body.push(<List className="book-list" key={`list-${block.id}`}>{items.map(renderBlock)}</List>)
    } else body.push(renderBlock(block))
  }
  return <main className="reader-main" id="main-content" tabIndex={-1}>
    <div className="top-reading-progress" role="progressbar" aria-label="本章阅读进度" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${progress * 100}%` }} /></div>
    <div className="reader-content">
      <div className="article-column">
        <div className="reading-breadcrumb"><div><a href="#/contents">全书目录</a><ChevronRight size={12} /><span>{chapterLabel(meta.number) || meta.title}</span></div><span className="reading-time">{meta.minutes} 分钟阅读 <span>·</span> p. {printedPage(meta.startPage)}–{printedPage(meta.endPage)}</span></div>
        <header className="chapter-header">
          <div className="chapter-kicker"><span className="chapter-big-number">{meta.number ? String(meta.number).padStart(2, '0') : '序'}</span><span className="kicker-rule" /><span>{meta.number ? `CHAPTER ${String(meta.number).padStart(2, '0')}` : meta.english.toUpperCase()}<small>{meta.group}</small></span></div>
          <h1>{meta.title}</h1>
          <p className="english-title" lang="en">{meta.english}</p>
          <div className="chapter-synopsis"><span>阅读导引</span><p>{meta.description}</p></div>
          <div className="chapter-byline"><span>CHRISTOPHER W. TOTTEN</span><div className="reading-language" role="group" aria-label="正文语言"><button aria-pressed={preferences.language === 'zh'} onClick={() => onLanguage('zh')}>中文译文</button><span aria-hidden="true">/</span><button aria-pressed={preferences.language === 'en'} onClick={() => onLanguage('en')} lang="en">English</button></div><button className={`bookmark-button ${isBookmarked ? 'saved' : ''}`} onClick={() => onBookmark(currentBlock.current || blocks[0])}>{isBookmarked ? <Check size={14} /> : <Bookmark size={14} />}<span>{isBookmarked ? '已存书签' : '保存书签'}</span></button></div>
        </header>
        <div className="mobile-reading-tools"><button onClick={() => setOutlineOpen(!outlineOpen)} aria-expanded={outlineOpen}><List size={14} /> 本章内容 <ChevronRight size={12} className={outlineOpen ? 'rotate' : ''} /></button><span>p. {printedPage(sourcePage)} <i /> {Math.round(progress * 100)}%</span></div>
        {outlineOpen && <nav className="mobile-outline" aria-label="本章页内目录">{headings.map(h => <a href={readLink(meta.id, h.id)} key={h.id} onClick={() => setOutlineOpen(false)}>{h.zh || h.text}<ArrowDown size={12} /></a>)}</nav>}
        {route.find && <div className="find-banner"><span>{blocks.some(b => b.text.toLowerCase().includes(route.find.toLowerCase())) ? '已标记' : '已定位'}「{route.find}」</span><a href={readLink(meta.id, route.block)} aria-label="取消搜索标记"><X size={14} /></a></div>}
        <article className={`book-prose ${meta.id === 'index' ? 'index-prose' : ''}`} lang={contentLanguage} style={{ '--reading-size': `${preferences.fontSize}px` } as React.CSSProperties} ref={articleRef} onClick={showNote}>{body}</article>
        <ReaderNotes key={`${meta.id}-${preferences.language}`} chapter={chapter} articleRef={articleRef} currentBlock={currentBlock} language={preferences.language} notes={readingNotes} sharedRevision={sharedNotesRevision} onOpen={onOpenNotes} />
        <div className="chapter-colophon"><span>本章结束 <span className="colophon-mark">◈</span></span><a href={`${bookAsset('original.pdf')}#page=${meta.startPage}`} target="_blank" rel="noreferrer">对照原书 p. {printedPage(meta.startPage)}–{printedPage(meta.endPage)} <ArrowUpRight size={12} /></a></div>
        <nav className="chapter-pagination" aria-label="相邻章节">
          {previous ? <a href={readLink(previous.id)} className="previous-chapter"><span><ArrowLeft size={14} /> 上一章</span><strong>{previous.title}</strong></a> : <span />}
          {next && <a href={readLink(next.id)} className="next-chapter"><span>下一章 <ArrowRight size={14} /></span><strong>{next.title}</strong></a>}
        </nav>
        <footer className="reading-footer"><span>建筑视角下的关卡设计</span><a href="#/contents">返回全书目录 <ArrowUpRight size={12} /></a></footer>
      </div>
      <aside className="page-outline" aria-label="本章页内目录">
        <span className="outline-title">本章内容<span>ON THIS PAGE</span></span>
        <a className={`outline-link outline-start ${!active ? 'active' : ''}`} href={readLink(meta.id, blocks[0]?.id)}>章节开篇</a>
        <nav>{headings.map((heading, i) => <a href={readLink(meta.id, heading.id)} key={heading.id} className={`outline-link ${active === heading.id ? 'active' : ''}`} aria-current={active === heading.id ? 'location' : undefined}><span className="outline-number">{String(i + 1).padStart(2, '0')}</span><span>{heading.zh || heading.text}</span></a>)}</nav>
        <div className="outline-position"><div><span>当前阅读</span><span className="tabular">{Math.round(progress * 100)}%</span></div><div className="outline-progress"><span style={{ width: `${progress * 100}%` }} /></div><a href={`${bookAsset('original.pdf')}#page=${sourcePage}`} target="_blank" rel="noreferrer">原书第 {printedPage(sourcePage)} 页 <ArrowUpRight size={11} /></a></div>
        <button className="back-to-top" onClick={() => window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })}>回到章首 <ArrowUp size={12} /></button>
        <span className="autosave-label"><span /> 阅读位置自动保存</span>
      </aside>
    </div>
    {zoom && <Dialog title={zoom.label || `原书第 ${printedPage(zoom.page)} 页插图`} onClose={() => setZoom(null)} className="image-dialog"><div className="zoom-image-wrap"><img src={bookAsset(zoom.src!)} alt={zoom.text || '原书插图'} /></div>{zoom.text && <p className="zoom-caption">{zoom.text}</p>}<a className="text-link image-source-link" href={`${bookAsset('original.pdf')}#page=${zoom.page}`} target="_blank" rel="noreferrer">查看原书页面 <ArrowUpRight size={13} /></a></Dialog>}
    {note && <Dialog title={`注释 ${note.number}`} onClose={() => setNote(null)} className="note-dialog"><div className="note-content" lang={preferences.language === 'zh' ? 'zh-CN' : 'en'} dangerouslySetInnerHTML={{ __html: note.html }} /><a className="text-link" href={readLink(meta.id, meta.headings.find(h => /^endnotes$/i.test(h.text))?.id)} onClick={() => setNote(null)}>查看本章全部注释 <ArrowRight size={14} /></a></Dialog>}
  </main>
}
