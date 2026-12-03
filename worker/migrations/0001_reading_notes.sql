CREATE TABLE shared_notes (
  id TEXT PRIMARY KEY,
  owner_hash TEXT NOT NULL,
  chapter TEXT NOT NULL,
  block TEXT NOT NULL,
  end_block TEXT NOT NULL,
  page INTEGER NOT NULL,
  language TEXT NOT NULL CHECK (language IN ('zh', 'en')),
  quote TEXT NOT NULL CHECK (length(quote) <= 3000),
  comment TEXT NOT NULL CHECK (length(comment) <= 5000),
  author TEXT NOT NULL DEFAULT '' CHECK (length(author) <= 40),
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL
);

CREATE INDEX notes_chapter_created ON shared_notes(chapter, created DESC, id DESC);
CREATE INDEX notes_block_created ON shared_notes(chapter, block, created DESC, id DESC);
CREATE INDEX notes_created ON shared_notes(created DESC, id DESC);
