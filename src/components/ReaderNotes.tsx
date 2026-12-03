import { useEffect, useRef, useState, type RefObject } from 'react'
import { MessageSquareText, PencilLine, Plus } from 'lucide-react'
import type { Block, Chapter } from '../types'
import { requestNotes, type NoteAnchor, type NotesRequest, type ReadingNote } from '../notes'

type Props = {
  chapter: Chapter
  articleRef: RefObject<HTMLElement | null>
  currentBlock: RefObject<Block | null>
  language: 'zh' | 'en'
  notes: ReadingNote[]
  sharedRevision: number
  onOpen: (request: NotesRequest) => void
}

type SelectionDraft = { anchor: NoteAnchor; top: number; left: number }
type Marker = { block: string; local: number; shared: number; top: number }

export default function ReaderNotes({ chapter, articleRef, currentBlock, language, notes, sharedRevision, onOpen }: Props) {
  const [selection, setSelection] = useState<SelectionDraft | null>(null)
  const [publicCounts, setPublicCounts] = useState<{ block: string; count: number }[]>([])
  const [markers, setMarkers] = useState<Marker[]>([])
  const buttonRef = useRef<HTMLButtonElement>(null)
  const thisChapter = notes.filter(n => n.chapter === chapter.meta.id)

  useEffect(() => {
    let canceled = false
    setPublicCounts([])
    requestNotes<{ anchors: { block: string; count: number }[] }>(`anchors?chapter=${encodeURIComponent(chapter.meta.id)}`)
      .then(data => { if (!canceled) setPublicCounts(data.anchors) })
      .catch(() => { /* The shared tab provides connection status and a retry action. */ })
    return () => { canceled = true }
  }, [chapter.meta.id, sharedRevision])

  useEffect(() => {
    const article = articleRef.current
    if (!article) return
    let timer = 0
    const update = () => {
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (document.querySelector('dialog[open]')) { setSelection(null); return }
        const selected = window.getSelection()
        if (!selected || selected.isCollapsed || !selected.rangeCount) { setSelection(null); return }
        const range = selected.getRangeAt(0)
        if (!article.contains(range.startContainer) || !article.contains(range.endContainer)) { setSelection(null); return }
        const blockFor = (node: Node) => (node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement)?.closest<HTMLElement>('[data-block]')
        const start = blockFor(range.startContainer)
        const end = blockFor(range.endContainer)
        const quote = selected.toString().trim()
        if (!start || !end || !quote) { setSelection(null); return }
        const rects = Array.from(range.getClientRects()).filter(r => r.width && r.bottom > 75 && r.top < innerHeight - 50)
        const rect = rects.at(-1)
        if (!rect) { setSelection(null); return }
        const block = chapter.blocks.find(b => b.id === start.id)
        if (!block) return
        const width = Math.min(270, innerWidth - 24)
        setSelection({
          anchor: { chapter: chapter.meta.id, block: start.id, endBlock: end.id, page: block.page, language, quote },
          top: Math.max(76, Math.min(innerHeight - 108, rect.bottom + 10)),
          left: Math.max(12, Math.min(innerWidth - width - 12, rect.left + rect.width / 2 - width / 2)),
        })
      }, 100)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) { setSelection(null); window.getSelection()?.removeAllRanges() }
    }
    document.addEventListener('selectionchange', update)
    document.addEventListener('pointerup', update)
    document.addEventListener('keyup', update)
    document.addEventListener('keydown', escape)
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, { passive: true })
    return () => {
      clearTimeout(timer)
      document.removeEventListener('selectionchange', update)
      document.removeEventListener('pointerup', update)
      document.removeEventListener('keyup', update)
      document.removeEventListener('keydown', escape)
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update)
    }
  }, [chapter, language, articleRef])

  useEffect(() => {
    const article = articleRef.current
    const column = article?.parentElement
    if (!article || !column) return
    const update = () => {
      const counts = new Map<string, { local: number; shared: number }>()
      for (const note of notes.filter(n => n.chapter === chapter.meta.id)) {
        const entry = counts.get(note.block) || { local: 0, shared: 0 }
        entry.local++
        counts.set(note.block, entry)
      }
      for (const anchor of publicCounts) {
        const entry = counts.get(anchor.block) || { local: 0, shared: 0 }
        entry.shared = anchor.count
        counts.set(anchor.block, entry)
      }
      const top = column.getBoundingClientRect().top
      setMarkers([...counts].flatMap(([block, count]) => {
        const el = document.getElementById(block)
        return el && article.contains(el) && el.getClientRects().length
          ? [{ block, ...count, top: el.getBoundingClientRect().top - top + 6 }]
          : []
      }))
    }
    const observer = new ResizeObserver(update)
    observer.observe(column)
    article.addEventListener('load', update, true)
    article.addEventListener('toggle', update, true)
    update()
    void document.fonts.ready.then(update)
    return () => {
      observer.disconnect()
      article.removeEventListener('load', update, true)
      article.removeEventListener('toggle', update, true)
    }
  }, [notes, publicCounts, chapter.meta.id, articleRef])

  const manual = () => {
    const block = currentBlock.current || chapter.blocks[0]
    if (!block) return
    onOpen({ chapter: chapter.meta.id, draft: { chapter: chapter.meta.id, block: block.id, page: block.page, language, quote: '' } })
  }
  return <>
    <div className="reading-note-marks" role="group" aria-label="段落阅读笔记">{markers.map(marker => <button key={marker.block} className={`reading-note-mark ${marker.local ? 'has-local' : ''}`} style={{ top: marker.top }} aria-label={`查看此段笔记：本地 ${marker.local} 条，共享 ${marker.shared} 条`} title={`本地 ${marker.local} 条 · 共享 ${marker.shared} 条`} onClick={() => onOpen({ chapter: chapter.meta.id, block: marker.block, tab: marker.local ? 'local' : 'shared' })}><MessageSquareText size={14} /></button>)}</div>
    {selection && <div className="selection-note-tool" role="region" aria-label="选中文字的笔记操作" style={{ top: selection.top, left: selection.left }}>
      <button ref={buttonRef} disabled={selection.anchor.quote.length > 3000} onPointerDown={event => { if (event.pointerType === 'mouse') event.preventDefault() }} onClick={() => {
        const draft = selection.anchor
        setSelection(null)
        onOpen({ chapter: chapter.meta.id, draft })
        window.getSelection()?.removeAllRanges()
      }}><Plus size={14} />{selection.anchor.quote.length > 3000 ? '每次摘录最多 3000 字' : '加入阅读笔记'}</button>
      <span>{selection.anchor.quote.length} 字</span>
    </div>}
    <div className="reader-notes-launcher" role="group" aria-label="阅读笔记工具"><button onClick={manual}><PencilLine size={14} />写笔记</button><button onClick={() => onOpen({ chapter: chapter.meta.id })}><MessageSquareText size={14} />笔记{thisChapter.length > 0 && <span>{thisChapter.length}</span>}</button></div>
  </>
}
