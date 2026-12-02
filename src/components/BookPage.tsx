import { useEffect } from 'react'
import { ArrowRight, ArrowUpRight, BookOpen, Download } from 'lucide-react'
import type { Book, ReadingPosition } from '../types'
import { bookAsset, chapterLabel, printedPage, readLink, readStorage } from '../lib'

const parts = [
  { group: '基础与方法', roman: 'I', english: 'Foundations & methods', range: '01—03', description: '从建筑史、绘图到设计流程，建立关卡设计的方法。' },
  { group: '空间与体验', roman: 'II', english: 'Space & experience', range: '04—07', description: '理解空间的组织方式，以及它如何引导行动与情绪。' },
  { group: '叙事与系统', roman: 'III', english: 'Narrative & systems', range: '08—13', description: '将教学、叙事、世界构建与社交体验融入关卡。' },
]

export default function BookPage({ book, readings }: { book: Book; readings: Record<string, ReadingPosition> }) {
  useEffect(() => { document.title = '建筑视角下的关卡设计 · 数字阅读版'; window.scrollTo(0, 0) }, [])
  const lastId = readStorage<string>('last-read', '')
  const last = book.chapters.find(c => c.id === lastId)
  const position = last ? readings[last.id] : null
  const hasRead = last && position && position.progress > .01
  const labyrinth = book.chapters.find(c => c.id === 'chapter-04')?.headings.find(h => h.text === 'Labyrinth')?.id || ''
  return <main className="reader-main book-main" id="main-content" tabIndex={-1}><div className="book-page">
    <div className="book-page-topline"><span>一本书，一间阅读室。</span><span>SECOND EDITION / 2019</span></div>
    <section className="book-opening" aria-labelledby="book-title">
      <div className="book-opening-text"><span className="eyebrow book-eyebrow">ON ARCHITECTURE & LEVEL DESIGN</span><h1 id="book-title">建筑视角下的<br />关卡设计<span>.</span></h1><p className="book-english-name" lang="en">An Architectural Approach<br />to Level Design</p><div className="book-author"><span>著</span><p>Christopher W. Totten<small>建筑与游戏设计研究者 · 教育者</small></p></div><p className="book-lede">空间，如何塑造游戏中的体验？</p><p className="book-introduction">从建筑的视角重新认识关卡设计。沿着建筑史、空间组织与环境叙事，理解玩家如何观察、穿行，又如何在一个虚构的世界中感受与行动。</p><div className="book-start-actions"><a className="primary-link" href={readLink(hasRead ? last.id : 'chapter-01')}>{hasRead ? '继续阅读' : '开始阅读'}<ArrowRight size={16} /></a><a className="quiet-link" href={readLink('introduction')}>先读引言 <ArrowUpRight size={12} /></a></div></div>
      <figure className="book-opening-plate"><a href={readLink('chapter-04', labyrinth)} aria-label="FIG. 4.11：阅读第四章，迷宫与游戏空间"><img src={bookAsset('figures/p201-1.webp')} alt="原书图 4.11：一条路径通向中心的单径迷宫平面图" width="648" height="648" /><span className="plate-corner">FIG. 4.11</span></a><figcaption><span>空间的路径，也是体验的路径。</span><span>原书第四章 · p. 155</span></figcaption><blockquote lang="en">“Architecture is the thoughtful<br />making of space.”<cite>— Louis Kahn</cite></blockquote></figure>
    </section>
    <div className="book-facts"><div><span>全书结构</span><strong>13 <small>章</small></strong></div><div><span>原书篇幅</span><strong>626 <small>页</small></strong></div><div><span>收录插图</span><strong>{book.stats.figures} <small>幅</small></strong></div><div><span>出版</span><strong className="publisher-fact">CRC Press<small>第二版 · 2019</small></strong></div></div>
    {hasRead && <a className="resume-reading" href={readLink(last.id)}><BookOpen size={18} /><div><span>接着上次的地方</span><strong>{chapterLabel(last.number)} {last.title}</strong><small>原书 p. {printedPage(position.page)} · 本章已读 {Math.round(position.progress * 100)}%</small></div><ArrowRight size={18} /></a>}
    <section className="book-structure"><div className="editorial-section-title"><span className="eyebrow">THE STRUCTURE</span><h2>从方法，到空间，再到体验。</h2><a href="#/contents">全书目录 <ArrowUpRight size={13} /></a></div><div className="book-parts">{parts.map(part => <div className="book-part" key={part.roman}><div className="part-kicker"><span>{part.roman}</span><small>CHAPTER {part.range}</small></div><h3>{part.group}</h3><span className="part-english">{part.english}</span><p>{part.description}</p><div className="part-chapters">{book.chapters.filter(c => c.group === part.group).map(c => <a key={c.id} href={readLink(c.id)}><span>{String(c.number).padStart(2, '0')}</span>{c.title}<ArrowUpRight size={10} /></a>)}</div></div>)}</div></section>
    <section className="about-edition"><div><span className="eyebrow">A NOTE ON THIS EDITION</span><h2>关于这份数字阅读版</h2></div><div><p>本网站以 Christopher W. Totten 的英文原著第二版为基础，将全书重新编排为适合屏幕连续阅读的中文译文。正文、图注、练习与注释均提供中文，阅读时可切换英文原文。</p><p>中文内容由 AI 辅助翻译，保留原书论述与参考资料；作品名、人名和引文信息保留必要的原文，便于查证。插图中的文字保留原貌，可结合中文图注阅读。</p><p>点击图注或页码，可以回到 PDF 原页核对；阅读位置、书签、正文语言和显示偏好会保存在当前浏览器。</p><a className="text-link" href={bookAsset('original.pdf')} target="_blank" rel="noreferrer"><Download size={13} /> 打开原书 PDF <span className="download-size">54.5 MB</span></a><div className="edition-source">Christopher W. Totten · CRC Press / Taylor & Francis<br />© 2019 Taylor & Francis Group, LLC · ISBN 978-0-8153-6136-7</div></div></section>
    <footer className="book-page-footer"><span>空间与关卡 <i /> THE ARCHITECTURE OF PLAY</span><a href={readLink('chapter-01')}>翻开第一章 <ArrowRight size={13} /></a></footer>
  </div></main>
}
