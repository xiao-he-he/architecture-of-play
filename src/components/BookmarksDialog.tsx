import { ArrowRight, Bookmark as BookmarkIcon, BookmarkPlus, Trash2 } from 'lucide-react'
import type { Book, Bookmark } from '../types'
import { printedPage, readLink } from '../lib'
import Dialog from './Dialog'

export default function BookmarksDialog({ book, bookmarks, onClose, onDelete, onSaveCurrent }: { book: Book; bookmarks: Bookmark[]; onClose: () => void; onDelete: (id: string) => void; onSaveCurrent?: () => void }) {
  return <Dialog title={`我的书签${bookmarks.length ? ` · ${bookmarks.length}` : ''}`} onClose={onClose} className="bookmarks-dialog">{onSaveCurrent && <div className="bookmark-save-row"><button className="text-link" onClick={onSaveCurrent}><BookmarkPlus size={15} />保存当前位置</button><span>留住此刻读到的段落</span></div>}{bookmarks.length ? <div className="bookmarks-list">{bookmarks.map(mark => {
    const chapter = book.chapters.find(c => c.id === mark.chapter)
    return <div className="bookmark-entry" key={mark.id}><a href={readLink(mark.chapter, mark.block)} onClick={onClose}><div className="bookmark-entry-meta"><span>{chapter?.title}</span><span>p. {printedPage(mark.page)}</span></div><p lang={/[\u3400-\u9fff]/.test(mark.text) ? 'zh-CN' : 'en'}>{mark.text}{mark.text.length >= 180 && '…'}</p><span className="bookmark-return">回到这一段 <ArrowRight size={12} /></span></a><button className="icon-button" aria-label={`删除${chapter?.title}第 ${printedPage(mark.page)} 页的书签`} onClick={() => onDelete(mark.id)}><Trash2 size={14} /></button></div>
  })}</div> : <div className="bookmarks-empty"><BookmarkIcon size={27} strokeWidth={1} /><h2>把想重读的地方，留在这里。</h2><p>{onSaveCurrent ? '点击「保存当前位置」，就能留住这一段。' : <>阅读时打开书签，点击「保存当前位置」，<br />就能从这里回到当时的段落。</>}</p>{!onSaveCurrent && <a href={readLink('chapter-01')} className="text-link" onClick={onClose}>开始阅读 <ArrowRight size={14} /></a>}</div>}<p className="bookmarks-note">书签保存在当前浏览器，不会上传。</p></Dialog>
}
