import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowUpRight, Download, Globe2, LockKeyhole, PencilLine, Plus, Upload } from 'lucide-react'
import type { Book } from '../types'
import { printedPage, readLink } from '../lib'
import { downloadNotes, parseNotesBackup, readNotes, requestNotes, withdrawNote, type NoteAnchor, type NotesRequest, type PublicNote, type ReadingNote } from '../notes'
import Dialog from './Dialog'

type Props = {
  book: Book
  request: NotesRequest
  notes: ReadingNote[]
  storageError: string
  mutate: (change: (notes: ReadingNote[]) => ReadingNote[]) => ReadingNote[]
  onClose: () => void
  onNew: () => void
  onSharedChange: () => void
}

export default function NotesDialog({ book, request, notes, storageError, mutate, onClose, onNew, onSharedChange }: Props) {
  const [tab, setTab] = useState<'local' | 'shared'>(request.tab || 'local')
  const [chapter, setChapter] = useState(request.chapter || '')
  const [block, setBlock] = useState(request.block || '')
  const [view, setView] = useState<'list' | 'edit' | 'share'>(request.draft ? 'edit' : 'list')
  const [editing, setEditing] = useState<ReadingNote | NoteAnchor | null>(request.draft || null)
  const [comment, setComment] = useState('')
  const [shareId, setShareId] = useState('')
  const [anonymous, setAnonymous] = useState(true)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState<{ id: string; action: 'delete' | 'withdraw' } | null>(null)
  const [discard, setDiscard] = useState(false)
  const [publicNotes, setPublicNotes] = useState<PublicNote[]>([])
  const [cursor, setCursor] = useState('')
  const [remoteStatus, setRemoteStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [remoteError, setRemoteError] = useState('')
  const [reload, setReload] = useState(0)
  const importRef = useRef<HTMLInputElement>(null)
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (view === 'edit') fieldRef.current?.focus()
    else headingRef.current?.focus()
  }, [view])

  useEffect(() => {
    if (tab !== 'shared' || view !== 'list') return
    let canceled = false
    setRemoteStatus('loading')
    setRemoteError('')
    setPublicNotes([])
    setCursor('')
    const params = new URLSearchParams()
    if (chapter) params.set('chapter', chapter)
    if (block) params.set('block', block)
    requestNotes<{ notes: PublicNote[]; cursor: string }>(`notes?${params}`).then(data => {
      if (canceled) return
      setPublicNotes(data.notes)
      setCursor(data.cursor)
      setRemoteStatus('ready')
    }).catch(e => { if (!canceled) { setRemoteError(e.message); setRemoteStatus('error') } })
    return () => { canceled = true }
  }, [tab, chapter, block, reload, view])

  const clearFeedback = () => { setError(''); setMessage(''); setConfirm(null); setDiscard(false) }
  const changed = view === 'edit' && comment !== (editing && 'comment' in editing ? editing.comment : '')
  const close = () => {
    if (busyRef.current) return
    if (changed) { setDiscard(true); return }
    onClose()
  }
  const back = () => {
    if (busyRef.current) return
    if (changed) { setDiscard(true); return }
    setView('list')
    clearFeedback()
  }
  const run = async (action: () => Promise<void>) => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setError('')
    try { await action() }
    catch (e) { setError(e instanceof Error ? e.message : '操作未完成，请重试。') }
    finally { busyRef.current = false; setBusy(false) }
  }
  const save = (event: FormEvent) => {
    event.preventDefault()
    if (!editing || (!comment.trim() && !editing.quote)) { setError('请写下笔记内容。'); return }
    try {
      const existing = 'id' in editing ? editing : null
      const now = Date.now()
      const note: ReadingNote = { ...editing, id: existing?.id || crypto.randomUUID(), comment: comment.trim(), created: existing?.created || now, updated: now }
      mutate(previous => {
        if (existing && !previous.some(n => n.id === existing.id)) throw new Error('这条笔记已在其他窗口删除，请复制内容后重新添加。')
        // Keep a newer sharing capability if another tab has just published.
        const latest = previous.find(n => n.id === note.id)
        const merged = latest ? { ...note, shareToken: latest.shareToken, shared: latest.shared } : note
        return [merged, ...previous.filter(n => n.id !== note.id)]
      })
      setView('list')
      setTab('local')
      setMessage('已保存到本地阅读笔记。')
      setError('')
      setEditing(null)
    } catch (e) { setError(e instanceof Error ? e.message : '笔记未能保存，请复制内容备份。') }
  }
  const startShare = (note: ReadingNote) => {
    clearFeedback()
    setShareId(note.id)
    setAnonymous(!note.shared?.author)
    setName(note.shared?.author || '')
    setView('share')
  }
  const publish = (event: FormEvent) => {
    event.preventDefault()
    void run(async () => {
      const note = readNotes().find(n => n.id === shareId)
      if (!note) throw new Error('这条本地笔记已经被删除。')
      const author = anonymous ? '' : name.trim()
      if (!anonymous && !author) throw new Error('请输入署名，或选择匿名分享。')
      const token = note.shareToken || Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('')
      // Persist the capability BEFORE sending anything; retries reuse this note ID.
      mutate(previous => previous.map(n => n.id === note.id ? { ...n, shareToken: token } : n))
      await requestNotes<PublicNote>(`notes/${note.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ chapter: note.chapter, block: note.block, endBlock: note.endBlock || note.block, page: note.page, language: note.language, quote: note.quote, comment: note.comment, author }),
      })
      mutate(previous => previous.map(n => n.id === note.id ? { ...n, shared: { author, updated: note.updated } } : n))
      setView('list')
      setTab('local')
      setMessage(`已${author ? `以「${author}」的署名` : '匿名'}分享，所有读者都可以看到。`)
      onSharedChange()
      setReload(n => n + 1)
    })
  }
  const performRemoval = (note: ReadingNote, action: 'delete' | 'withdraw') => void run(async () => {
    await withdrawNote(note)
    mutate(previous => action === 'delete' ? previous.filter(n => n.id !== note.id) : previous.map(n => n.id === note.id ? { ...n, shared: undefined, shareToken: undefined } : n))
    setConfirm(null)
    setMessage(action === 'delete' ? '笔记已删除。' : '已撤回共享，本地笔记仍然保留。')
    onSharedChange()
  })
  const loadMore = () => void run(async () => {
    const params = new URLSearchParams({ cursor })
    if (chapter) params.set('chapter', chapter)
    if (block) params.set('block', block)
    const data = await requestNotes<{ notes: PublicNote[]; cursor: string }>(`notes?${params}`)
    setPublicNotes(previous => [...previous, ...data.notes.filter(n => !previous.some(p => p.id === n.id))])
    setCursor(data.cursor)
  })
  const local = notes.filter(n => (!chapter || n.chapter === chapter) && (!block || n.block === block))
  const shareNote = notes.find(n => n.id === shareId)
  const title = view === 'edit' ? editing && 'id' in editing ? '编辑阅读笔记' : '添加阅读笔记' : view === 'share' ? '分享阅读笔记' : '阅读笔记'
  const quote = (note: NoteAnchor) => note.quote ? <blockquote className="reading-note-quote" lang={note.language === 'en' ? 'en' : 'zh-CN'}>{note.quote}</blockquote> : null
  const location = (note: NoteAnchor) => <a className="note-location" href={readLink(note.chapter, note.block)} onClick={event => {
    if (changed || busyRef.current) { event.preventDefault(); close() }
    else onClose()
  }}>{book.chapters.find(c => c.id === note.chapter)?.title} <span>p. {printedPage(note.page)}</span><ArrowUpRight size={12} /></a>

  return <Dialog title={title} onClose={close} className={`reading-notes-dialog ${view !== 'list' ? 'notes-editor-dialog' : ''}`}>
    {view !== 'list' && <button className="note-back" onClick={back} disabled={busy}><ArrowLeft size={13} /> 返回笔记</button>}
    <h2 className="notes-view-heading" tabIndex={-1} ref={headingRef}>{view === 'edit' ? editing?.quote ? '留下这一段，也留下你的想法。' : '记下此刻的想法。' : view === 'share' ? '与读到这里的人分享。' : '页边的想法'}</h2>
    {(error || storageError) && <p className="notes-error" role="alert">{error || storageError}</p>}
    {message && <p className="notes-feedback" role="status">{message}</p>}
    {discard && <div className="notes-confirm" role="alert"><p>这段笔记还没有保存。</p><button onClick={() => { setDiscard(false); fieldRef.current?.focus() }}>继续编辑</button><button onClick={onClose}>放弃并关闭</button></div>}
    {view === 'edit' && editing && <form onSubmit={save}>
      {location(editing)}
      {quote(editing)}
      <div className="notes-field"><label htmlFor="reading-note-comment">{editing.quote ? '我的批注（选填）' : '笔记内容'}</label><textarea id="reading-note-comment" ref={fieldRef} value={comment} onChange={e => { setComment(e.target.value); setDiscard(false) }} rows={6} maxLength={5000} placeholder={editing.quote ? '这段文字让你想到了什么？' : '写下思考、疑问，或想进一步查阅的资料。'} /></div>
      <div className="notes-field-meta"><span><LockKeyhole size={12} /> 先存本地，分享由你决定</span><span>{comment.length} / 5000</span></div>
      {'shared' in editing && editing.shared && <p className="notes-hint">此处只修改本地版本。保存后可选择更新共享版本。</p>}
      <div className="notes-form-actions"><button type="button" className="note-secondary" onClick={back}>取消</button><button type="submit" className="note-primary">保存到本地笔记</button></div>
    </form>}
    {view === 'share' && shareNote && <form onSubmit={publish}>
      <p className="notes-hint">以下摘录与批注将公开，所有访问网站的人都可以阅读。本地原稿会保留。</p>
      {quote(shareNote)}
      {shareNote.comment && <p className="reading-note-comment">{shareNote.comment}</p>}
      <fieldset className="notes-identity" disabled={busy}><legend>分享署名</legend><label><input type="radio" name="notes-identity" checked={anonymous} onChange={() => setAnonymous(true)} />匿名</label><label><input type="radio" name="notes-identity" checked={!anonymous} onChange={() => setAnonymous(false)} />填写名字</label>{!anonymous && <div className="notes-field"><label htmlFor="reading-note-author">你的名字</label><input id="reading-note-author" value={name} onChange={e => setName(e.target.value)} maxLength={40} autoComplete="nickname" required /></div>}</fieldset>
      <p className="notes-hint">无需注册。保留此浏览器的数据或笔记备份，之后可撤回自己的分享。</p>
      <div className="notes-form-actions"><button type="button" className="note-secondary" onClick={back} disabled={busy}>取消</button><button type="submit" className="note-primary" disabled={busy}><Globe2 size={14} />{busy ? '正在分享…' : '确认公开分享'}</button></div>
    </form>}
    {view === 'list' && <>
      <div className="notes-tabs" role="tablist" aria-label="笔记类型">{(['local', 'shared'] as const).map(t => <button key={t} id={`notes-tab-${t}`} role="tab" aria-selected={tab === t} aria-controls="notes-panel" tabIndex={tab === t ? 0 : -1} onClick={() => { setTab(t); clearFeedback() }} onKeyDown={event => {
        if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
          event.preventDefault()
          const next = event.key === 'Home' ? 'local' : event.key === 'End' ? 'shared' : t === 'local' ? 'shared' : 'local'
          setTab(next)
          clearFeedback()
          document.getElementById(`notes-tab-${next}`)?.focus()
        }
      }}>{t === 'local' ? <LockKeyhole size={13} /> : <Globe2 size={13} />}{t === 'local' ? `本地阅读笔记${notes.length ? ` · ${notes.length}` : ''}` : '共享阅读笔记'}</button>)}</div>
      <div className="notes-toolbar"><label htmlFor="notes-chapter">范围<select id="notes-chapter" value={chapter} onChange={e => { setChapter(e.target.value); setBlock(''); clearFeedback() }}><option value="">全书</option>{book.chapters.map(c => <option value={c.id} key={c.id}>{c.title}</option>)}</select></label>{block && <button className="text-link" onClick={() => setBlock('')}>此段 · 查看整章</button>}<button className="text-link notes-new" onClick={onNew}><Plus size={14} />写笔记</button></div>
      <section id="notes-panel" role="tabpanel" aria-labelledby={`notes-tab-${tab}`} aria-busy={tab === 'shared' && remoteStatus === 'loading'}>
        <p className="notes-hint">{tab === 'local' ? '只保存在当前浏览器。选择一条笔记，即可主动分享。' : '来自所有读者的公开笔记。署名由分享者自行填写。'}</p>
        {tab === 'shared' && remoteStatus === 'loading' && <p className="notes-empty" role="status">正在读取共享笔记…</p>}
        {tab === 'shared' && remoteStatus === 'error' && <div className="notes-empty"><p role="alert">{remoteError}</p><button className="text-link" onClick={() => setReload(n => n + 1)}>重新连接</button></div>}
        {(tab === 'local' || remoteStatus === 'ready') && (tab === 'local' ? local : publicNotes).map(note => {
          const own = tab === 'local' ? note as ReadingNote : null
          return <article className="reading-note-entry" key={note.id}>
            <div className="reading-note-meta">{location(note)}<time dateTime={new Date(note.created).toISOString()}>{new Date(note.created).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })}</time></div>
            {quote(note)}
            {note.comment && <p className="reading-note-comment">{note.comment}</p>}
            {own ? <div className="reading-note-actions">
              <button onClick={() => { clearFeedback(); setEditing(own); setComment(own.comment); setView('edit') }}><PencilLine size={12} />编辑批注</button>
              <button onClick={() => startShare(own)}><Globe2 size={12} />{own.shared ? own.shared.updated === own.updated ? '已共享 · 修改署名' : '更新共享版本' : '分享'}</button>
              {own.shareToken && <button onClick={() => { clearFeedback(); setConfirm({ id: own.id, action: 'withdraw' }) }}>撤回共享</button>}
              <button className="note-delete" onClick={() => { clearFeedback(); setConfirm({ id: own.id, action: 'delete' }) }}>删除</button>
            </div> : <div className="reading-note-public-author"><Globe2 size={11} /><span>{(note as PublicNote).author || '匿名读者'}</span><span>共享笔记</span></div>}
            {confirm?.id === note.id && own && <div className="notes-confirm"><p>{confirm.action === 'withdraw' ? '撤回后其他读者将无法再看到，本地笔记会保留。' : own.shareToken ? '删除本地笔记，并撤回可能已经公开的共享版本？' : '删除这条本地笔记？'}</p><button disabled={busy} onClick={() => setConfirm(null)}>取消</button><button disabled={busy} onClick={() => performRemoval(own, confirm.action)}>{busy ? '处理中…' : confirm.action === 'delete' ? '确认删除' : '确认撤回'}</button></div>}
          </article>
        })}
        {tab === 'local' && !local.length && <div className="notes-empty"><p>{block ? '这一段还没有本地笔记。' : '这里还没有阅读笔记。'}</p><p>选中正文即可摘录，也可以直接写下想法。</p></div>}
        {tab === 'shared' && remoteStatus === 'ready' && !publicNotes.length && <div className="notes-empty"><p>这里还没有共享笔记。</p><p>可以从本地笔记中选择一条，与其他读者分享。</p></div>}
        {tab === 'shared' && cursor && <button className="notes-load-more text-link" disabled={busy} onClick={loadMore}>{busy ? '读取中…' : '继续读取共享笔记'}</button>}
      </section>
      {tab === 'local' && <footer className="notes-backup"><div><button disabled={!notes.length} onClick={() => { try { downloadNotes() } catch { setError('备份未能导出，请重试。') } }}><Download size={12} />导出备份</button><button onClick={() => importRef.current?.click()}><Upload size={12} />导入备份</button><input ref={importRef} type="file" accept="application/json,.json" aria-label="选择笔记备份文件" hidden onChange={event => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (!file) return
        void run(async () => {
          if (file.size > 10_000_000) throw new Error('备份文件过大。')
          const imported = parseNotesBackup(await file.text())
          if (imported.some(n => !book.chapters.some(c => c.id === n.chapter))) throw new Error('备份包含不属于本书的笔记。')
          mutate(previous => {
            const map = new Map(previous.map(n => [n.id, n]))
            for (const note of imported) if (!map.has(note.id) || map.get(note.id)!.updated < note.updated) map.set(note.id, note)
            return [...map.values()].sort((a, b) => b.updated - a.updated)
          })
          setMessage('备份已导入，重复笔记保留较新的版本。')
        })
      }} /></div><p>清理浏览器数据前请备份。备份含共享管理凭证，请自行保管。</p></footer>}
    </>}
    {busy && <span className="sr-only" role="status">正在处理，请稍候。</span>}
  </Dialog>
}
