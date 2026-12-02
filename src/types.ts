export interface Heading {
  id: string
  text: string
  zh: string
  level: number
  page: number
}

export interface ChapterMeta {
  id: string
  number: number | null
  title: string
  english: string
  startPage: number
  endPage: number
  printedStart: number | null
  group: string
  description: string
  words: number
  minutes: number
  figures: number
  headings: Heading[]
}

export interface Book {
  title: string
  english: string
  author: string
  edition: string
  publisher: string
  pages: number
  chapters: ChapterMeta[]
  stats: { words: number; figures: number; blocks: number }
  translation?: { language: string; method: string; date: string; characters: number; blocks: number; sourceLanguage: string }
}

export interface Block {
  id: string
  type: 'p' | 'heading' | 'figure' | 'caption' | 'li' | 'note' | 'quote' | 'attribution' | 'index' | 'table'
  text: string
  html?: string
  page: number
  level?: number
  zh?: string
  originalText?: string
  continuationOf?: string
  src?: string
  label?: string
  width?: number
  height?: number
  headers?: string[]
  rows?: string[][]
}

export interface Chapter {
  meta: ChapterMeta
  blocks: Block[]
  language?: 'zh-CN' | 'en'
}

export interface ReadingPosition {
  progress: number
  block: string
  offset: number
  updated: number
  page: number
}

export interface Bookmark {
  id: string
  chapter: string
  block: string
  text: string
  page: number
  created: number
}

export interface Preferences {
  theme: 'light' | 'dark'
  fontSize: number
  focus: boolean
  language: 'zh' | 'en'
}

export interface SearchEntry {
  chapter: string
  id: string
  text: string
  type: string
  page: number
  original?: string
}

export interface SearchResult extends SearchEntry {
  score: number
}

export interface Route {
  page: 'read' | 'book' | 'contents'
  chapter: string
  block: string
  find: string
}
