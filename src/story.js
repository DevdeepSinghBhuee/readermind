// Finding chapters, and loading and saving the notes about them.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const byName = new Intl.Collator('en', { numeric: true, sensitivity: 'base' }).compare;
const HEADING = /^\s*(?:#{1,3}\s*)?((?:chapter|episode|part|scene)\s+(?:\d+|[ivxlcdm]+|[a-z]+(?:-[a-z]+)?)\b[^\n]{0,100})$/gim;

function listFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => byName(a.name, b.name)).flatMap((d) => {
    if (d.name.startsWith('.') || d.name === 'node_modules') return [];
    const full = path.join(dir, d.name);
    if (d.isDirectory()) return listFiles(full);
    return /\.(md|txt)$/i.test(d.name) && !/^readme/i.test(d.name) ? [full] : [];
  });
}

export function splitChapters(text) {
  const marks = [...text.matchAll(HEADING)];
  if (marks.length < 2) return [{ title: '', text: text.trim() }];
  const opening = text.slice(0, marks[0].index).trim();
  const chapters = marks.map((m, i) => ({ title: m[1].trim(), text: text.slice(m.index + m[0].length, marks[i + 1]?.index).trim() }));
  // A contents page lists the headings with nothing under them.
  const real = chapters.filter((c) => c.text.length > 0);
  if (opening.length > 600) real.unshift({ title: 'Opening', text: opening });
  return real;
}

export function loadChapters(where) {
  if (!fs.existsSync(where)) throw new Error(`I can't find ${where}`);
  const isDir = fs.statSync(where).isDirectory();
  const found = [];
  for (const file of isDir ? listFiles(where) : [where]) {
    const parts = path.relative(where, file).split(path.sep);
    const book = isDir && parts.length > 1 ? tidyName(parts[0]) : '';
    for (const c of splitChapters(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))) {
      if (!c.text) continue;
      const first = c.text.match(/^#{1,3}\s+(.+)$/m);
      found.push({ book, title: c.title || (first && c.text.startsWith(first[0]) ? first[1].trim() : tidyName(path.parse(file).name)), text: c.text });
    }
  }
  return found.map((c, i) => ({ chapter: i + 1, hash: createHash('sha256').update(c.text).digest('hex').slice(0, 16), ...c }));
}

const tidyName = (s) => { const t = s.replace(/[-_]+/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1); };

export function loadNotes(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => /^\d+\.json$/.test(f)).sort(byName).map((f) => {
    try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); }
    catch (e) { throw new Error(`${path.join(dir, f)} isn't valid JSON: ${e.message}`); }
  });
}

export function saveNote(dir, note) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${String(note.chapter).padStart(3, '0')}.json`);
  fs.writeFileSync(file + '.tmp', JSON.stringify(note, null, 2) + '\n');
  fs.renameSync(file + '.tmp', file);
  return file;
}
