// Where things are in the text. A model may only copy words from the page: this file finds them,
// so a page number is always worked out from the story and never taken from the model.

const PAGE = 275; // Words on a typical paperback page, used to estimate page numbers.
const countWords = (s) => s.match(/\S+/g)?.length ?? 0;

// Paragraphs are numbered from 1 in each chapter. Headings don't count.
export function paragraphs(chapter) {
  const out = [];
  let words = chapter.wordsBefore ?? 0;
  for (const m of chapter.text.matchAll(/[^\n]*\S[^\n]*(?:\n[^\n]*\S[^\n]*)*/g)) {
    if (/^\s*#{1,6}\s[^\n]*$/.test(m[0])) continue;
    out.push({ chapter: chapter.chapter, para: out.length + 1, page: Math.floor(words / PAGE) + 1, line: (chapter.line ?? 1) + chapter.text.slice(0, m.index).split('\n').length - 1, text: m[0].trim() });
    words += countWords(m[0]);
  }
  return out;
}

// Ignores capitals, spacing, curly quotes and Markdown marks, so small copying differences still match.
export const plain = (s) => String(s).normalize('NFKC').toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[*_]/g, '').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();

export function finder(chapter) {
  const list = paragraphs(chapter).map((p) => ({ ...p, plain: plain(p.text) }));
  return (quote) => {
    const words = plain(quote).replace(/^["'.…]+|["'.…,]+$/g, '');
    if (words.length < 6) return undefined;
    const hit = list.find((p) => p.plain.includes(words));
    return hit && { chapter: hit.chapter, para: hit.para, page: hit.page, quote: String(quote).trim().slice(0, 200) };
  };
}

// Every paragraph that uses one of these names or phrases, as whole words.
export function mentions(chapters, names) {
  const escaped = names.map(plain).filter(Boolean).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!escaped.length) return [];
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${escaped.join('|')})(?![\\p{L}\\p{N}])`, 'u');
  return chapters.flatMap((c) => paragraphs(c).filter((p) => pattern.test(plain(p.text))).map((p) => ({ ...p, title: c.title, file: c.file, snippet: snippet(p.text, pattern) })));
}

function snippet(text, pattern) {
  const flat = text.replace(/\s+/g, ' '), at = Math.max(0, plain(flat).search(pattern));
  const start = at > 60 ? flat.indexOf(' ', at - 50) + 1 : 0, end = start + 130 >= flat.length ? flat.length : flat.lastIndexOf(' ', start + 130);
  return (start ? '…' : '') + flat.slice(start, end) + (end < flat.length ? '…' : '');
}

export const tokens = (text) => Math.round(text.length / 4); // The usual rough estimate for English.
