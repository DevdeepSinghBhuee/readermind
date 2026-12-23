// The reader's mind. Pure functions with no imports: the command line and the web page both run this file.
//
// A story is stored as one small note per chapter. buildMind() replays the notes up to any chapter,
// so you get what a first-time reader knows, wonders and has started to forget at exactly that point.

export const KINDS = ['person', 'place', 'group', 'thing', 'idea'];

export function toId(text) {
  return String(text ?? '')
    .normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
}

// How clearly the reader remembers something, from 0 to 1.
// It fades with every chapter that passes, and fades more slowly each time it comes back.
export function memory(chapters, now) {
  const seen = [...new Set(chapters)].filter((c) => c <= now).sort((a, b) => a - b);
  if (!seen.length) return 0;
  const hold = Math.min(60, 4 * 1.6 ** (seen.length - 1));
  return Math.exp(-(now - seen.at(-1)) / hold);
}

export function memoryWord(strength) {
  return strength >= 0.6 ? 'clear' : strength >= 0.3 ? 'fading' : 'nearly forgotten';
}

// author: true also shows facts marked hidden, which the reader hasn't been told yet.
export function buildMind(notes, at = Infinity, { author = false } = {}) {
  const read = notes.filter((n) => n.chapter <= at).sort((a, b) => a.chapter - b.chapter);
  const now = read.at(-1)?.chapter ?? 0;
  const nodes = new Map(), bonds = new Map(), facts = new Map(), questions = new Map(), guesses = new Map();

  for (const note of read) {
    const ch = note.chapter;
    const see = (id) => { const n = nodes.get(id); if (n && n.seen.at(-1) !== ch) n.seen.push(ch); };

    for (const m of note.meet ?? []) {
      const old = nodes.get(m.id);
      if (old) {
        if (m.about) old.about = m.about;
        if (m.icon) old.icon = m.icon;
        old.aliases = [...new Set([...old.aliases, ...(m.aliases ?? [])])];
      } else {
        nodes.set(m.id, { id: m.id, name: m.name, kind: m.kind, about: m.about ?? '', aliases: m.aliases ?? [], icon: m.icon, first: ch, seen: [], status: '', dead: false });
      }
      see(m.id);
    }
    for (const id of [...(note.appear ?? []), ...(note.flashback ?? [])]) see(id);

    for (const b of note.bonds ?? []) {
      const key = [b.from, b.to].sort().join('|');
      const bond = bonds.get(key) ?? { from: b.from, to: b.to, history: [] };
      bond.history.push({ chapter: ch, label: b.label, feeling: b.feeling ?? 0, ...(b.at ? { at: b.at } : {}) });
      Object.assign(bond, { from: b.from, to: b.to, label: b.label, feeling: b.feeling ?? 0 });
      bonds.set(key, bond);
    }
    for (const c of note.changes ?? []) {
      const n = nodes.get(c.id);
      if (!n) continue;
      n.status = c.status;
      n.statusAt = c.at;
      if (typeof c.dead === 'boolean') { n.dead = c.dead; n.diedIn = c.dead ? ch : undefined; }
    }

    for (const f of note.facts ?? []) {
      const old = facts.get(f.id);
      if (old) { old.seen.push(ch); continue; }
      facts.set(f.id, {
        id: f.id, text: f.text, about: f.about ?? [], secret: !!f.secret, hidden: !!f.hidden, first: ch, seen: [ch], at: f.at, learnedAt: {},
        knownBy: Object.fromEntries((f.knownBy ?? []).map((id) => [id, ch])),
      });
    }
    for (const l of note.learn ?? []) {
      const f = facts.get(l.fact);
      if (!f) continue;
      f.seen.push(ch);
      for (const who of l.who ?? []) {
        if (who === 'reader') { if (f.hidden) f.revealed = ch; f.hidden = false; }
        else if (!(who in f.knownBy)) { f.knownBy[who] = ch; if (l.at) f.learnedAt[who] = l.at; }
      }
    }
    for (const u of note.uses ?? []) facts.get(u.fact)?.seen.push(ch);

    for (const q of note.questions ?? []) {
      if (questions.has(q.id)) questions.get(q.id).seen.push(ch);
      else questions.set(q.id, { id: q.id, text: q.text, about: q.about ?? [], first: ch, seen: [ch], at: q.at });
    }
    for (const id of note.touch ?? []) questions.get(id)?.seen.push(ch);
    for (const a of note.answers ?? []) {
      const q = questions.get(a.question);
      if (q) { q.answer = a.text; q.answerAt = a.at; q.answered = ch; q.seen.push(ch); }
    }

    for (const g of note.guesses ?? []) {
      const old = guesses.get(g.id);
      if (old) { old.sure = g.sure; continue; }
      guesses.set(g.id, { id: g.id, text: g.text, sure: g.sure, about: g.about ?? [], first: ch });
    }
    for (const r of note.guessResults ?? []) {
      const g = guesses.get(r.guess);
      if (g) { g.result = r.result; g.resultText = r.text; g.ended = ch; }
    }
  }

  const fade = (item) => ({ ...item, memory: memory(item.seen, now) });
  const degree = {};
  for (const b of bonds.values()) for (const id of [b.from, b.to]) degree[id] = (degree[id] ?? 0) + 1;
  return {
    now,
    chapters: read,
    nodes: [...nodes.values()].map((n) => ({ ...fade(n), weight: n.seen.length + (degree[n.id] ?? 0) })),
    bonds: [...bonds.values()],
    events: read.flatMap((n) => (n.events ?? []).map((e, i) => ({ ...e, who: e.who ?? [], chapter: n.chapter, i, when: n.when, date: e.date ?? n.date }))),
    facts: [...facts.values()].filter((f) => author || !f.hidden).map(fade),
    questions: [...questions.values()].map(fade),
    guesses: [...guesses.values()],
  };
}

export function findNode(mind, text) {
  const id = toId(text);
  if (!id) return undefined;
  return mind.nodes.find((n) => n.id === id)
    ?? mind.nodes.find((n) => [n.name, ...n.aliases].some((name) => toId(name) === id))
    ?? mind.nodes.find((n) => toId(n.name).split('-').includes(id));
}

// People the reader can see are missing something: the fact is about them and they don't know it.
export function inTheDark(mind, fact) {
  return fact.about.filter((id) => {
    const n = mind.nodes.find((x) => x.id === id);
    return n?.kind === 'person' && !n.dead && !(id in fact.knownBy);
  });
}

// The shortest chain of bonds between two people, as [{ from, to, label }]. Undefined if nothing links them.
export function path(mind, from, to) {
  const came = new Map([[from, null]]), queue = [from];
  while (queue.length) {
    const here = queue.shift();
    if (here === to) {
      const steps = [];
      for (let id = to; came.get(id); id = came.get(id).from) steps.unshift({ from: came.get(id).from, to: id, label: came.get(id).label });
      return steps;
    }
    for (const b of mind.bonds) {
      const next = b.from === here ? b.to : b.to === here ? b.from : undefined;
      if (next && !came.has(next)) { came.set(next, { from: here, label: b.label }); queue.push(next); }
    }
  }
  return undefined;
}

// Everything the memory holds, as one Markdown story bible.
export function bible(mind, title = 'My story') {
  const name = (id) => mind.nodes.find((n) => n.id === id)?.name ?? id;
  const names = (ids) => ids.map(name).join(', ') || 'nobody in the story';
  const out = [`# ${title}: story bible`, `Up to chapter ${mind.now}. Made by ReaderMind.`];
  const heads = { person: 'People', place: 'Places', group: 'Groups', thing: 'Things', idea: 'Ideas' };
  for (const kind of KINDS) {
    const list = mind.nodes.filter((n) => n.kind === kind).sort((a, b) => b.weight - a.weight);
    if (!list.length) continue;
    out.push(`## ${heads[kind]}`);
    for (const n of list) {
      const lines = [`### ${n.name}`, n.about, `- In chapters: ${n.seen.join(', ')}`];
      if (n.aliases.length) lines.push(`- Also called: ${n.aliases.join(', ')}`);
      if (n.status) lines.push(`- Now: ${n.status}`);
      for (const b of mind.bonds.filter((x) => x.from === n.id || x.to === n.id)) lines.push(`- ${name(b.from === n.id ? b.to : b.from)}: ${b.history.map((h) => `${h.label} (ch ${h.chapter})`).join(', then ')}`);
      out.push(lines.filter(Boolean).join('\n'));
    }
  }
  if (mind.facts.length) out.push('## Who knows what', mind.facts.map((f) => `- ${f.text} Known by: ${names(Object.keys(f.knownBy))}.${f.hidden ? ' **The reader does not know this yet.**' : ''}`).join('\n'));
  if (mind.questions.length) out.push('## Threads', mind.questions.map((q) => `- [${q.answered ? 'x' : ' '}] ${q.text} (from ch ${q.first}${q.answered ? `, answered in ch ${q.answered}: ${q.answer}` : ''})`).join('\n'));
  out.push('## Timeline', mind.chapters.map((c) => `${c.chapter}. **${c.title}**${c.when ? ` (${c.when})` : ''}: ${c.summary}${(c.events ?? []).map((e) => `\n   - ${e.text}`).join('')}`).join('\n'));
  return out.join('\n\n') + '\n';
}

// The mind in the reader's own voice. It's built from the notes, so it can't invent anything.
export function readerSays(mind) {
  if (!mind.chapters.length) return ["I haven't started reading yet."];
  const name = (id) => mind.nodes.find((n) => n.id === id)?.name ?? id;
  const lines = [];
  const people = mind.nodes.filter((n) => n.kind === 'person');
  const top = [...people].sort((a, b) => b.weight * b.memory - a.weight * a.memory)[0];
  if (top) lines.push(people.length === 1 ? `I've met one person so far: ${top.name}.` : `I've met ${people.length} people. The one on my mind most is ${top.name}.`);
  const open = mind.questions.filter((q) => !q.answered).sort((a, b) => b.memory - a.memory || b.first - a.first);
  if (open.length) lines.push(`What I want to know most: ${open[0].text}`);
  const guess = mind.guesses.filter((g) => !g.result).sort((a, b) => b.sure - a.sure)[0];
  if (guess) lines.push(`My best guess, and I'm ${guess.sure}% sure: ${guess.text}`);
  const dark = mind.facts.filter((f) => f.secret && !f.hidden).map((f) => ({ f, who: inTheDark(mind, f) })).filter((x) => x.who.length).at(-1);
  if (dark) lines.push(`I know something ${dark.who.map(name).join(' and ')} ${dark.who.length > 1 ? "don't" : "doesn't"}: ${dark.f.text}`);
  const lost = open.filter((q) => q.memory < 0.3).at(-1);
  if (lost) lines.push(`I'd nearly forgotten this one: ${lost.text}`);
  return lines;
}

// How a reader might enjoy the story so far, out of 10, worked out only from the notes.
// The rules are simple and open so you can argue with them. It isn't a prediction of real reviews.
export function readerScore(mind) {
  const chapters = mind.chapters, count = chapters.length;
  if (count < 3) return { score: null, parts: [], why: 'I need at least three chapters before I can score anything.' };
  const clamp = (x) => Math.round(Math.min(10, Math.max(0, x)) * 10) / 10;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const parts = [];

  const before = chapters.slice(0, -1);
  const pulled = before.filter((c) => mind.questions.some((q) => q.first <= c.chapter && !(q.answered <= c.chapter) && memory(q.seen, c.chapter) >= 0.3)).length;
  parts.push({ name: 'Pull', score: clamp((10 * pulled) / before.length), why: `${pulled} of ${plural(before.length, 'chapter')} left me with a question I still cared about.` });

  const paid = mind.questions.filter((q) => q.answered).length, lost = mind.questions.filter((q) => !q.answered && q.memory < 0.3).length;
  if (paid + lost) parts.push({ name: 'Payoff', score: clamp((10 * paid) / (paid + lost)), why: `${plural(paid, 'question')} answered, ${lost} forgotten along the way.` });

  const wrong = mind.guesses.filter((g) => g.result === 'wrong').length;
  const reveals = mind.facts.filter((f) => f.secret && (f.revealed || Object.values(f.knownBy).some((c) => c > f.first))).length;
  parts.push({ name: 'Surprise', score: clamp((10 * (wrong + reveals)) / (count / 3)), why: `I guessed wrong ${plural(wrong, 'time')}, and ${plural(reveals, 'secret')} came out.` });

  const people = mind.nodes.filter((n) => n.kind === 'person').sort((a, b) => b.weight - a.weight).slice(0, 6);
  const moved = people.filter((n) => mind.bonds.some((b) => (b.from === n.id || b.to === n.id) && b.history.some((h) => Math.abs(h.feeling) === 2))).length;
  if (people.length) parts.push({ name: 'Heart', score: clamp((10 * moved) / people.length), why: `${moved} of the ${people.length} main people love or hate somebody or something strongly.` });

  const t = chapters.map((c) => c.feeling?.tension ?? 5), range = Math.max(...t) - Math.min(...t);
  const step = t.slice(1).reduce((sum, x, i) => sum + Math.abs(x - t[i]), 0) / (count - 1);
  parts.push({ name: 'Rhythm', score: clamp(5 * Math.min(1, range / 5) + 5 * Math.min(1, step / 1.5)), why: `Tension went from ${Math.min(...t)} to ${Math.max(...t)} out of 10, moving about ${step.toFixed(1)} a chapter.` });

  const score = clamp(parts.reduce((sum, p) => sum + p.score, 0) / parts.length);
  const weak = [...parts].sort((a, b) => a.score - b.score)[0];
  return { score, parts, why: weak.score < 8 ? `${weak.name} is the weakest part.` : 'Nothing stands out as weak.' };
}

// Things a careful reader would write in the margin.
export function check(notes) {
  const found = [];
  const add = (level, chapter, text) => found.push({ level, chapter, text });
  const sorted = [...notes].sort((a, b) => a.chapter - b.chapter);

  for (const note of sorted) {
    const before = buildMind(sorted, note.chapter - 1, { author: true });
    const here = buildMind(sorted, note.chapter, { author: true });
    const name = (id) => here.nodes.find((n) => n.id === id)?.name ?? id;
    const changed = new Set((note.changes ?? []).filter((c) => c.dead === false).map((c) => c.id));
    for (const id of note.appear ?? []) {
      const n = before.nodes.find((x) => x.id === id);
      if (n?.dead && !changed.has(id) && !(note.flashback ?? []).includes(id)) add('slip', note.chapter, `${n.name} died in chapter ${n.diedIn} but is here again.`);
    }
    for (const u of note.uses ?? []) {
      const f = here.facts.find((x) => x.id === u.fact);
      if (f && !(u.who in f.knownBy)) add('slip', note.chapter, `${name(u.who)} acts on something they haven't learned yet: ${f.text}`);
    }
  }

  const end = buildMind(sorted, Infinity, { author: true });
  for (const q of end.questions.filter((x) => !x.answered)) {
    const last = Math.max(...q.seen);
    if (q.memory < 0.3) add('forgotten', last, `Last mentioned in chapter ${last}, never answered: ${q.text}`);
    else add('open', q.first, `Still open: ${q.text}`);
  }
  for (const n of end.nodes) {
    if (n.kind === 'person' && !n.dead && n.seen.length >= 3 && n.memory < 0.3) add('forgotten', n.seen.at(-1), `${n.name} was in ${n.seen.length} chapters, then disappears after chapter ${n.seen.at(-1)}.`);
  }
  for (const f of end.facts.filter((x) => x.hidden)) add('kept', f.first, `The reader still hasn't been told: ${f.text}`);
  return found;
}

// A short memory of the whole story, for an AI or a person about to read or write the next chapter.
// It stays under `limit` characters however long the series gets. Anything in `include` always goes first.
// Marks like @3:12 mean chapter 3, paragraph 12, so an AI can open just that passage.
export function brief(mind, { limit = 9000, include = [], ids = false } = {}) {
  const must = new Set(include);
  const tag = (x) => (ids ? `[${x.id}] ` : '');
  const name = (id) => mind.nodes.find((n) => n.id === id)?.name ?? id;
  const ref = (at) => (at ? ` @${at.chapter}:${at.para}` : '');
  const near = (x) => (x.about ?? []).some((id) => must.has(id));
  const rank = (list, score) => [...list].sort((a, b) => score(b) - score(a));

  const parts = [
    ['PEOPLE, PLACES AND THINGS', 0.34, rank(mind.nodes, (n) => (must.has(n.id) ? 1e6 : 0) + n.weight * (0.2 + n.memory)).map((n) =>
      `- ${tag(n)}${n.name} (${n.kind}${n.dead ? ', dead' : ''}): ${n.about}${n.status ? ` Now: ${n.status}.${ref(n.statusAt)}` : ''} Last seen in chapter ${n.seen.at(-1)}.`)],
    ['HOW THEY FEEL ABOUT EACH OTHER', 0.14, rank(mind.bonds, (b) => (must.has(b.from) || must.has(b.to) ? 1000 : 0) + b.history.at(-1).chapter).map((b) =>
      `- ${name(b.from)} and ${name(b.to)}: ${b.label} (${b.feeling > 0 ? '+' : ''}${b.feeling})${ref(b.history.at(-1).at)}`)],
    ['QUESTIONS STILL OPEN', 0.18, rank(mind.questions.filter((q) => !q.answered), (q) => (near(q) ? 1000 : 0) + q.memory).map((q) =>
      `- ${tag(q)}${q.text} (${memoryWord(q.memory)}, last touched in chapter ${Math.max(...q.seen)})${ref(q.at)}`)],
    ['WHO KNOWS WHAT', 0.2, rank(mind.facts, (f) => (near(f) ? 1000 : 0) + (f.secret ? 10 : 0) + f.memory).map((f) =>
      `- ${tag(f)}${f.text} Known by: ${Object.keys(f.knownBy).map(name).join(', ') || 'nobody in the story'}.${f.hidden ? ' HIDDEN FROM THE READER.' : ''}${ref(f.at)}`)],
    ["THE READER'S GUESSES", 0.06, mind.guesses.filter((g) => !g.result).map((g) => `- ${tag(g)}${g.text} (${g.sure}% sure)`)],
    ['THE STORY SO FAR, NEWEST FIRST', 0.08, [...mind.chapters].reverse().map((c) => `- ${c.chapter}. ${c.title}: ${c.summary}`)],
  ];

  const placed = mind.facts.some((f) => f.at) || mind.questions.some((q) => q.at);
  let out = placed ? 'Marks like @3:12 mean chapter 3, paragraph 12. To read one: readermind passage 3:12\n\n' : '', spare = -out.length;
  for (const [title, share, lines] of parts) {
    let room = limit * share + spare, body = '', left = 0;
    room -= title.length + 40;
    for (const line of lines) {
      if (left || line.length + 1 > room) { left++; continue; }
      body += line + '\n'; room -= line.length + 1;
    }
    if (left) body += `(and ${left} more)\n`;
    if (body) out += `${title}\n${body}\n`;
    spare = Math.max(0, room);
  }
  return out.trim();
}

// Turns whatever a model or a person wrote into a safe note. Unknown references are dropped and reported.
// `find` looks a quote up in the chapter. Quotes that aren't really there are dropped, so every place is true.
export function cleanNote(raw, before, chapter, title = '', find = null) {
  const warnings = [];
  const list = (x) => (Array.isArray(x) ? x : []);
  const text = (x, max = 400) => (typeof x === 'string' || typeof x === 'number' ? String(x).trim().slice(0, max) : '');
  const number = (x, lo, hi, other) => (Number.isFinite(Number(x)) && x !== null && x !== '' ? Math.min(hi, Math.max(lo, Math.round(Number(x)))) : other);
  const place = (x) => {
    const quote = text(x?.quote, 200);
    if (!quote) return {};
    const at = find?.(quote);
    if (!at) warnings.push(find ? `These words aren't in the chapter, so I left the place out: "${quote.slice(0, 60)}"` : 'I need the story to check quotes. Add --story <folder>.');
    return at ? { at } : {};
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('A chapter note must be a JSON object.');

  const meet = [], known = [...before.nodes];
  for (const m of list(raw.meet)) {
    const name = text(m?.name, 80);
    if (!name) continue;
    const same = findExact(known, m.id) ?? findExact(known, name);
    const id = same?.id ?? (toId(m.id) || toId(name));
    if (!id || id === 'reader') { warnings.push(`Skipped a name that can't be used: ${name}`); continue; }
    const node = { id, name: same?.name ?? name, kind: KINDS.includes(m.kind) ? m.kind : same?.kind ?? 'thing', about: text(m.about), ...(/^[a-z0-9-]{2,30}$/.test(m.icon ?? '') ? { icon: m.icon } : {}), aliases: list(m.aliases).map((a) => text(a, 80)).filter(Boolean) };
    meet.push(node);
    if (!same) known.push(node);
  }
  const who = (ref, where) => {
    const n = findExact(known, ref);
    if (!n && text(ref)) warnings.push(`${where} mentions "${text(ref, 60)}", who isn't in the story yet. Skipped.`);
    return n?.id;
  };
  const people = (refs, where) => [...new Set(list(refs).map((r) => who(r, where)).filter(Boolean))];
  const pick = (old, fresh, ref, where) => {
    const id = toId(ref);
    if (old.some((x) => x.id === id) || fresh.some((x) => x.id === id)) return id;
    if (id) warnings.push(`${where} points at "${id}", which doesn't exist. Skipped.`);
    return undefined;
  };
  const make = (items, extra) => list(items).map((x) => (text(x?.text) ? { id: toId(x.id) || toId(x.text).slice(0, 60), text: text(x.text), about: people(x.about, 'about'), ...extra(x), ...place(x) } : null)).filter((x) => x?.id);

  const facts = make(raw.facts, (f) => ({ secret: !!f.secret, ...(f.hidden ? { hidden: true } : {}), knownBy: people(f.knownBy, 'knownBy') }));
  const questions = make(raw.questions, () => ({}));
  const guesses = make(raw.guesses, (g) => ({ sure: number(g.sure, 0, 100, 50) }));
  const tidy = (items, fn) => list(items).map((x) => (x && typeof x === 'object' ? fn(x) : null)).filter(Boolean);

  const date = (x) => (/^-?\d{1,6}(-\d{2}){0,2}$/.test(x ?? '') ? { date: String(x) } : {});
  const note = {
    chapter,
    title: text(raw.title, 120) || title || `Chapter ${chapter}`,
    ...(text(raw.book, 120) ? { book: text(raw.book, 120) } : {}),
    summary: text(raw.summary, 700),
    ...(text(raw.when, 120) ? { when: text(raw.when, 120) } : {}),
    ...date(raw.date),
    feeling: { tension: number(raw.feeling?.tension, 0, 10, 5), note: text(raw.feeling?.note, 240) },
    meet,
    appear: people(raw.appear, 'appear'),
    flashback: people(raw.flashback, 'flashback'),
    bonds: tidy(raw.bonds, (b) => {
      const from = who(b.from, 'bonds'), to = who(b.to, 'bonds');
      return from && to && from !== to ? { from, to, label: text(b.label, 120) || 'connected', feeling: number(b.feeling, -2, 2, 0), ...place(b) } : null;
    }),
    changes: tidy(raw.changes, (c) => {
      const id = who(c.id, 'changes');
      return id ? { id, status: text(c.status, 160), ...(typeof c.dead === 'boolean' ? { dead: c.dead } : {}), ...place(c) } : null;
    }),
    events: tidy(raw.events, (e) => (text(e.text) ? { text: text(e.text, 240), who: people(e.who, 'events'), ...(e.big ? { big: true } : {}), ...date(e.date), ...place(e) } : null)),
    facts,
    learn: tidy(raw.learn, (l) => {
      const fact = pick(before.facts, facts, l.fact, 'learn');
      const reader = list(l.who).some((w) => toId(w) === 'reader');
      const others = people(list(l.who).filter((w) => toId(w) !== 'reader'), 'learn');
      return fact && (reader || others.length) ? { fact, who: [...(reader ? ['reader'] : []), ...others], ...place(l) } : null;
    }),
    uses: tidy(raw.uses, (u) => {
      const id = who(u.who, 'uses'), fact = pick(before.facts, facts, u.fact, 'uses');
      return id && fact ? { who: id, fact } : null;
    }),
    questions,
    touch: list(raw.touch).map((id) => pick(before.questions, questions, id, 'touch')).filter(Boolean),
    answers: tidy(raw.answers, (a) => {
      const question = pick(before.questions, questions, a.question, 'answers');
      return question ? { question, text: text(a.text), ...place(a) } : null;
    }),
    guesses,
    guessResults: tidy(raw.guessResults, (r) => {
      const guess = pick(before.guesses, guesses, r.guess, 'guessResults');
      return guess && ['right', 'wrong'].includes(r.result) ? { guess, result: r.result, text: text(r.text) } : null;
    }),
  };
  for (const [key, value] of Object.entries(note)) if (Array.isArray(value) && !value.length) delete note[key];
  return { note, warnings };
}

function findExact(nodes, ref) {
  const id = toId(ref);
  return id ? nodes.find((n) => n.id === id) ?? nodes.find((n) => [n.name, ...(n.aliases ?? [])].some((x) => toId(x) === id)) : undefined;
}
