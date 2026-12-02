import { useEffect, useRef, useState } from 'react'
import { ArrowRight, CornerDownLeft, Search, X } from 'lucide-react'
import type { Book, SearchResult } from '../types'
import { bookAsset, printedPage, readLink } from '../lib'
import Dialog from './Dialog'

const examples = ['视线', '图底关系', '灰盒', '叙事', '空间']

function Snippet({ text, query }: { text: string; query: string }) {
  const match = text.toLowerCase().indexOf(query.trim().toLowerCase())
  const start = Math.max(0, match - 65)
  const snippet = text.slice(start, start + 200)
  if (match < 0 || !query.trim()) return <>{snippet}{text.length > start + 200 && '…'}</>
  const at = match - start
  return <>{start > 0 && '…'}{snippet.slice(0, at)}<mark>{snippet.slice(at, at + query.trim().length)}</mark>{snippet.slice(at + query.trim().length)}{text.length > start + 200 && '…'}</>
}

export default function SearchDialog({ book, onClose }: { book: Book; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [total, setTotal] = useState(0)
  const [selected, setSelected] = useState(-1)
  const workerRef = useRef<Worker | null>(null)
  const request = useRef(0)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const worker = new Worker(new URL('../search.worker.ts', import.meta.url), { type: 'module' })
    workerRef.current = worker
    worker.onmessage = event => {
      const message = event.data
      if (message.type === 'ready') setReady(true)
      if (message.type === 'error') setError(message.error)
      if (message.type === 'results' && message.id === request.current) {
        setResults(message.results)
        setTotal(message.total)
        setSelected(-1)
        setBusy(false)
      }
    }
    worker.onerror = () => { setError('全文索引暂时无法打开，请关闭后重试。'); setBusy(false) }
    worker.postMessage({ type: 'init', url: new URL(bookAsset('search-index.json'), location.href).href, chapters: book.chapters })
    input.current?.focus()
    return () => worker.terminate()
  }, [book])
  useEffect(() => {
    request.current++
    setResults([])
    setSelected(-1)
    if (!ready || !query.trim()) { setBusy(false); setTotal(0); return }
    setBusy(true)
    const id = request.current
    const timeout = setTimeout(() => workerRef.current?.postMessage({ type: 'search', id, query }), 130)
    return () => clearTimeout(timeout)
  }, [query, ready])
  useEffect(() => {
    if (selected >= 0) document.getElementById(`search-result-${selected}`)?.scrollIntoView({ block: 'nearest' })
  }, [selected])
  const select = (result: SearchResult) => {
    location.hash = readLink(result.chapter, result.id, result.type === 'chapter' ? '' : query).slice(1)
    onClose()
  }
  return <Dialog title="搜索全书" onClose={onClose} className="search-dialog">
    <div className="search-input-wrap"><Search size={20} /><input ref={input} autoFocus value={query} onChange={e => setQuery(e.target.value.slice(0, 100))} placeholder="搜索章节、正文或一个概念…" aria-label="搜索章节和正文" role="combobox" aria-controls="search-results" aria-expanded={results.length > 0} aria-activedescendant={selected >= 0 ? `search-result-${selected}` : undefined} autoComplete="off" onKeyDown={event => {
      if (event.key === 'ArrowDown' && results.length) { event.preventDefault(); setSelected(i => Math.min(i + 1, results.length - 1)) }
      if (event.key === 'ArrowUp' && results.length) { event.preventDefault(); setSelected(i => Math.max(0, i - 1)) }
      if (event.key === 'Enter' && results.length) { event.preventDefault(); select(results[selected >= 0 ? selected : 0]) }
    }} />{query && <button className="icon-button" aria-label="清除搜索" onClick={() => { setQuery(''); input.current?.focus() }}><X size={17} /></button>}</div>
    {!query && <div className="search-empty"><span className="eyebrow">FIND A PASSAGE</span><p>从一个概念，找到书中的一段话。</p><div className="search-suggestions">{examples.map(term => <button key={term} onClick={() => setQuery(term)}>{term}<ArrowRight size={11} /></button>)}</div><small>搜索中文全文，也可以输入英文原文中的术语。<br />索引仅在本地浏览器检索。</small></div>}
    {query && <><div className="search-status" role="status" aria-live="polite">{error || (!ready ? '正在打开全文索引…' : busy ? '正在查找…' : total ? `找到 ${total} 处匹配${total > 50 ? ' · 显示前 50 条' : ''}` : '没有找到匹配的段落。')}<span>{query}</span></div><div className="search-results" id="search-results" role="listbox" aria-label="搜索结果">
      {results.map((result, i) => {
        const chapter = book.chapters.find(c => c.id === result.chapter)!
        return <a href={readLink(result.chapter, result.id, result.type === 'chapter' ? '' : query)} role="option" aria-selected={i === selected} className={`search-result ${i === selected ? 'selected' : ''}`} id={`search-result-${i}`} key={`${result.chapter}/${result.id}`} onClick={onClose} onMouseEnter={() => setSelected(i)}>
          <div className="search-result-meta"><span>{result.type === 'chapter' ? '章节' : result.type === 'heading' ? '小节' : '正文'}<i />{chapter.title}</span><span>p. {printedPage(result.page)}<ArrowRight size={12} /></span></div><p lang={result.type === 'chapter' ? 'zh' : 'zh-CN'}><Snippet text={result.text} query={query} /></p>
          {result.original && !result.text.toLowerCase().includes(query.trim().toLowerCase()) && <small className="search-original" lang="en"><span>原文匹配</span><Snippet text={result.original} query={query} /></small>}
        </a>
      })}
    </div>{ready && !busy && !error && !results.length && <p className="no-search-results">可以换一个词，或试试英文术语，如 “sight lines”。</p>}</>}
    <div className="search-dialog-footer"><span><kbd>↑</kbd><kbd>↓</kbd> 选择 <kbd><CornerDownLeft size={10} /></kbd> 打开</span><span><kbd>Esc</kbd> 关闭</span></div>
  </Dialog>
}
