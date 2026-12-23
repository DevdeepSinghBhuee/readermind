const $ = (id) => document.getElementById(id);
const SVG = 'http://www.w3.org/2000/svg';
const LIMIT = 70; // How many marks to draw at once. Search and "who" links always bring the rest in.

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children.filter((c) => c !== null && c !== undefined));
  return node;
}
function svg(tag, attrs = {}, ...children) {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...children);
  return node;
}

const notes = [...NOTES].sort((a, b) => a.chapter - b.chapter);
const all = buildMind(notes, Infinity, { author: true });
const state = { step: 0, author: false, picked: null, zoom: 1, x: 0, y: 0 };
const group = (kind) => (kind === 'person' ? 'person' : kind === 'place' ? 'place' : 'other');

// Everyone gets one fixed spot for the whole story, so nobody jumps around as you move through it.
const spots = layout(all);
function layout(mind) {
  const list = [...mind.nodes].sort((a, b) => b.weight - a.weight).slice(0, 400);
  const at = new Map(list.map((n, i) => {
    const r = Math.sqrt((i + 0.5) / list.length), t = i * 2.39996;
    return [n.id, { x: r * Math.cos(t), y: r * Math.sin(t), vx: 0, vy: 0 }];
  }));
  const links = mind.bonds.filter((b) => at.has(b.from) && at.has(b.to)).map((b) => [at.get(b.from), at.get(b.to), 1]);
  // People and things that share chapters also pull together a little.
  for (const n of notes) {
    const here = [...new Set([...(n.appear ?? []), ...(n.meet ?? []).map((m) => m.id)])].filter((id) => at.has(id));
    for (let i = 1; i < here.length; i++) links.push([at.get(here[0]), at.get(here[i]), 0.12]);
  }
  const p = [...at.values()], k = 1.5 / Math.sqrt(p.length || 1);
  for (let round = 0; round < 300; round++) {
    const heat = 0.09 * (1 - round / 300);
    for (const a of p) { a.vx = -a.x * 0.35; a.vy = -a.y * 0.35; }
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
      const dx = p[i].x - p[j].x || 1e-4, dy = p[i].y - p[j].y || 1e-4, d2 = dx * dx + dy * dy + 1e-4, f = (k * k) / d2;
      p[i].vx += dx * f; p[i].vy += dy * f; p[j].vx -= dx * f; p[j].vy -= dy * f;
    }
    for (const [a, b, w] of links) {
      const dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy), f = (w * d) / k;
      a.vx -= dx * f; a.vy -= dy * f; b.vx += dx * f; b.vy += dy * f;
    }
    for (const a of p) { const v = Math.hypot(a.vx, a.vy) || 1, m = Math.min(v, heat); a.x += (a.vx / v) * m; a.y += (a.vy / v) * m; }
  }
  const xs = p.map((a) => a.x), ys = p.map((a) => a.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  for (const a of p) { a.x = x1 > x0 ? (a.x - x0) / (x1 - x0) : 0.5; a.y = y1 > y0 ? (a.y - y0) / (y1 - y0) : 0.5; }
  return at;
}

let mind;
const nameOf = (id) => mind.nodes.find((n) => n.id === id)?.name ?? all.nodes.find((n) => n.id === id)?.name ?? id;

function draw() {
  mind = buildMind(notes, notes[state.step]?.chapter ?? 0, { author: state.author });
  if (state.picked && !mind.nodes.some((n) => n.id === state.picked)) state.picked = null;
  drawGraph(); drawPanel(); drawFooter();
  $('names').replaceChildren(...mind.nodes.map((n) => el('option', { value: n.name })));
}

function shape(kind, r) {
  if (kind === 'person') return svg('circle', { class: 'mark', r });
  if (kind === 'place') return svg('rect', { class: 'mark', x: -r * 0.9, y: -r * 0.9, width: r * 1.8, height: r * 1.8, rx: 3 });
  return svg('path', { class: 'mark', d: `M0 ${-r * 1.2}L${r * 1.2} 0L0 ${r * 1.2}L${-r * 1.2} 0Z` });
}

function drawGraph() {
  const box = $('graph'), W = box.clientWidth || 800, H = box.clientHeight || 500;
  const padX = Math.min(80, W * 0.14), top = 34, bottom = 44;
  const near = new Set([state.picked]);
  if (state.picked) for (const b of mind.bonds) { if (b.from === state.picked) near.add(b.to); if (b.to === state.picked) near.add(b.from); }
  const shown = [...mind.nodes].filter((n) => spots.has(n.id))
    .sort((a, b) => near.has(b.id) - near.has(a.id) || b.weight * (0.3 + b.memory) - a.weight * (0.3 + a.memory)).slice(0, LIMIT);
  const ids = new Set(shown.map((n) => n.id));
  const pos = (id) => { const s = spots.get(id); return [(padX + s.x * (W - 2 * padX)) * state.zoom + state.x, (top + s.y * (H - top - bottom)) * state.zoom + state.y]; };
  const dim = (id) => state.picked && !near.has(id);
  const out = [];

  for (const b of mind.bonds) {
    if (!ids.has(b.from) || !ids.has(b.to)) continue;
    const [x1, y1] = pos(b.from), [x2, y2] = pos(b.to);
    const faint = state.picked && b.from !== state.picked && b.to !== state.picked;
    const line = svg('line', { x1, y1, x2, y2, class: `edge${b.feeling < 0 ? ' cold' : ''}${Math.abs(b.feeling) === 2 ? ' strong' : ''}`, opacity: faint ? 0.12 : 0.85 });
    const hit = svg('line', { x1, y1, x2, y2, stroke: 'transparent', 'stroke-width': 14 });
    hover(hit, () => `${nameOf(b.from)} and ${nameOf(b.to)}: ${b.label}`);
    out.push(line, hit);
  }

  // Give names to the most important marks first, and skip a name that would sit on another one.
  const taken = shown.map((n) => { const [x, y] = pos(n.id); return [x - 9, y - 9, x + 9, y + 9]; }), few = shown.length <= 12;
  const marks = [];
  for (const n of shown) {
    const [x, y] = pos(n.id), r = Math.min(20, 8 + 2.2 * Math.sqrt(n.weight));
    const label = n.name.length > 24 ? n.name.slice(0, 23) + '…' : n.name;
    const w = label.length * 7 + 8, dx = state.zoom === 1 ? Math.max(0, w / 2 + 4 - x) - Math.max(0, x + w / 2 + 4 - W) : 0;
    const spot = [r + 17, -r - 8].map((dy) => ({ dy, a: [x + dx - w / 2, y + dy - 13, x + dx + w / 2, y + dy + 4] }))
      .find(({ a }) => few || !taken.some((t) => a[0] < t[2] && a[2] > t[0] && a[1] < t[3] && a[3] > t[1]));
    if (spot) taken.push(spot.a);
    const g = svg('g', {
      class: `node ${group(n.kind)}${n.dead ? ' dead' : ''}${n.id === state.picked ? ' picked' : ''}`, transform: `translate(${x} ${y})`,
      opacity: dim(n.id) ? 0.15 : 0.5 + 0.5 * n.memory, tabindex: 0, role: 'button', 'aria-label': `${n.name}, ${n.kind}, ${memoryWord(n.memory)}`,
    }, svg('circle', { class: 'hit', r: Math.max(18, r + 4) }), shape(group(n.kind), r));
    if (spot) { const t = svg('text', { x: dx, y: spot.dy }); t.textContent = label; g.append(t); }
    hover(g, () => `${n.name}${n.dead ? ' (dead)' : ''}. ${n.about} The reader's memory: ${memoryWord(n.memory)}.`);
    const choose = () => { state.picked = state.picked === n.id ? null : n.id; draw(); document.querySelector('.node.picked')?.focus({ preventScroll: true }); };
    g.addEventListener('click', (e) => { e.stopPropagation(); if (!moved) choose(); });
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); } });
    marks.unshift(g);
  }
  box.replaceChildren(...out, ...marks);
  const more = mind.nodes.length - shown.length;
  const item = (mark, text) => { const s = svg('svg', { viewBox: '-8 -7 16 14', 'aria-hidden': 'true' }); s.append(mark); return el('span', {}, s, text); };
  const mark = (kind) => { const g = svg('g', { class: kind }); g.append(shape(kind, 6)); return g; };
  $('legend').replaceChildren(
    item(mark('person'), 'Person'), item(mark('place'), 'Place'), item(mark('other'), 'Thing, group or idea'),
    item(svg('line', { x1: -8, x2: 8, class: 'edge' }), 'Warm or neutral'), item(svg('line', { x1: -8, x2: 8, class: 'edge cold' }), 'Painful or hostile'),
    el('span', {}, 'Paler means the reader is forgetting'), more > 0 ? el('span', {}, `${more} more: use search`) : null || '');
}

function hover(node, text) {
  const tip = $('tip');
  const show = (e) => {
    tip.textContent = text(); tip.hidden = false;
    const area = tip.parentElement.getBoundingClientRect(), at = e.clientX === undefined ? node.getBoundingClientRect() : { left: e.clientX, top: e.clientY };
    tip.style.left = `${Math.max(8, Math.min(at.left - area.left + 14, area.width - tip.offsetWidth - 8))}px`;
    tip.style.top = `${Math.max(8, Math.min(at.top - area.top + 14, area.height - tip.offsetHeight - 8))}px`;
  };
  node.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') show(e); });
  node.addEventListener('pointerleave', () => { tip.hidden = true; });
}

const link = (id) => el('button', { className: 'link', type: 'button', textContent: nameOf(id), onclick: () => { state.picked = id; draw(); $('panel').scrollTop = 0; } });
function names(ids) {
  const out = [];
  ids.forEach((id, i) => { if (i) out.push(i === ids.length - 1 ? ' and ' : ', '); out.push(mind.nodes.some((n) => n.id === id) ? link(id) : nameOf(id)); });
  return out;
}
const where = (at) => (at ? `Chapter ${at.chapter}, about page ${at.page}, paragraph ${at.para}: “${at.quote}”` : null);
const place = (at) => (at ? soft(where(at)) : null);
const soft = (...x) => el('span', { className: 'soft' }, ...x);
const part = (title, items) => (items.length ? [el('h3', { textContent: title }), el('ul', {}, ...items)] : []);

function factItem(f) {
  const known = Object.keys(f.knownBy), dark = inTheDark(mind, f);
  return el('li', {}, f.text, place(f.at),
    f.hidden ? soft('The reader hasn\'t been told this.') : null,
    known.length ? soft('Known by ', ...names(known)) : soft('Nobody in the story knows'),
    dark.length ? soft(...names(dark), dark.length > 1 ? " don't know" : " doesn't know") : null);
}

function scoreCard(title, s) {
  return [el('h3', { textContent: s.score === null ? title : `${title}: ${s.score}/10` }), s.parts.length ? el('ul', { className: 'scores' }, ...s.parts.map((p) => {
    const bar = el('span', { className: 'bar' }, el('i')); bar.firstChild.style.width = `${p.score * 10}%`;
    return el('li', {}, el('div', { className: 'row' }, el('span', { textContent: p.name }), bar, el('b', { textContent: p.score })), soft(p.why));
  })) : null, el('p', { className: 'soft', textContent: s.fix ? `Best: ${s.best} Fix first: ${s.fix}` : s.why })];
}

function drawPanel() {
  const panel = $('panel'), n = mind.nodes.find((x) => x.id === state.picked);
  if (n) {
    const bonds = mind.bonds.filter((b) => b.from === n.id || b.to === n.id);
    panel.replaceChildren(
      el('button', { type: 'button', className: 'link', textContent: '← Back to the reader\'s mind', onclick: () => { state.picked = null; draw(); } }),
      el('h2', { textContent: n.name + (n.dead ? ` (died in chapter ${n.diedIn})` : ''), style: 'margin-top:14px' }), el('p', { textContent: n.about }),
      n.status ? el('p', {}, `Now: ${n.status}`, place(n.statusAt)) : '',
      el('p', { className: 'soft', textContent: `In chapter${n.seen.length > 1 ? 's' : ''} ${n.seen.join(', ')}. The reader's memory of them is ${memoryWord(n.memory)}.` }),
      ...part('Bonds', bonds.map((b) => el('li', {}, link(b.from === n.id ? b.to : b.from), `: ${b.label}`, place(b.history.at(-1).at), b.history.length > 1 ? soft('Before: ' + b.history.slice(0, -1).map((h) => `${h.label} (ch ${h.chapter})`).join(', then ')) : null))),
      ...part('Knows', mind.facts.filter((f) => n.id in f.knownBy).map((f) => el('li', {}, f.text, soft(where(f.learnedAt[n.id]) ?? `Since chapter ${f.knownBy[n.id]}`)))),
      ...part("Doesn't know", mind.facts.filter((f) => inTheDark(mind, f).includes(n.id)).map((f) => el('li', {}, f.text))),
      ...part('What the reader wonders about them', mind.questions.filter((q) => !q.answered && q.about.includes(n.id)).map((q) => el('li', {}, q.text))));
    return;
  }
  const open = mind.questions.filter((q) => !q.answered).sort((a, b) => b.memory - a.memory);
  const wondering = (q) => el('li', {}, q.text, soft(`From chapter ${q.first}, ${memoryWord(q.memory)}`), place(q.at));
  panel.replaceChildren(
    el('h2', { textContent: "The reader's mind" }), el('div', { className: 'says' }, ...readerSays(mind).map((t) => el('p', { textContent: t }))),
    ...part('Still wondering', open.filter((q) => q.memory >= 0.3).map(wondering)),
    ...part('Nearly forgotten', open.filter((q) => q.memory < 0.3).map(wondering)),
    ...part('Guesses', mind.guesses.map((g) => el('li', {}, g.text, soft(g.result ? `${g.result === 'right' ? '✓ Right' : '✗ Wrong'}: ${g.resultText}` : `${g.sure}% sure`)))),
    ...part('Secrets, and who knows them', mind.facts.filter((f) => f.secret || f.hidden).map(factItem)),
    ...scoreCard("Reader's score so far", readerScore(mind)).filter(Boolean),
    ...(CRITIC_SCORE && CRITIC_SCORE.chapter <= mind.now ? scoreCard("Critic's score", CRITIC_SCORE) : []),
    ...part('Answered', mind.questions.filter((q) => q.answered).map((q) => el('li', {}, q.text, soft(`Chapter ${q.answered}: ${q.answer}`), place(q.answerAt)))));
}

function drawFooter() {
  const note = notes[state.step];
  $('chapter').textContent = note ? `${note.book ? `${note.book}, ` : ''}${note.chapter}. ${note.title}` : 'Nothing read yet';
  $('feeling').textContent = note?.feeling?.note ?? '';
  $('back').disabled = state.step <= 0; $('next').disabled = state.step >= notes.length - 1;
  $('slider').value = state.step;
  $('slider').setAttribute('aria-valuetext', $('chapter').textContent);
  const box = $('tension'), W = box.clientWidth || 800, H = box.clientHeight || 44;
  const point = (n, i) => [notes.length > 1 ? 8 + (i / (notes.length - 1)) * (W - 16) : W / 2, H - 5 - ((n.feeling?.tension ?? 5) / 10) * (H - 12)];
  const line = (list) => list.map((n, i) => `${i ? 'L' : 'M'}${point(n, i).join(' ')}`).join('');
  const word = svg('text', { x: 0, y: 8 }); word.textContent = 'Tension';
  const [cx, cy] = note ? point(note, state.step) : [0, 0];
  box.replaceChildren(svg('path', { d: line(notes) }), svg('path', { class: 'read', d: line(notes.slice(0, state.step + 1)) }), svg('circle', { cx, cy, r: 5 }), word);
}

// ---- controls ----
const go = (step) => { state.step = Math.max(0, Math.min(notes.length - 1, step)); draw(); };
$('slider').addEventListener('input', (e) => go(Number(e.target.value)));
$('back').addEventListener('click', () => go(state.step - 1));
$('next').addEventListener('click', () => go(state.step + 1));
$('author').addEventListener('change', (e) => { state.author = e.target.checked; draw(); });
$('search').addEventListener('input', (e) => {
  const q = toId(e.target.value), n = q.length > 1 && (findNode(mind, q) ?? mind.nodes.find((x) => toId(x.name).startsWith(q)));
  if (n && n.id !== state.picked) { state.picked = n.id; draw(); }
  if (!q && state.picked) { state.picked = null; draw(); }
});
document.addEventListener('keydown', (e) => {
  if (e.target.matches('input')) return;
  if (e.key === 'ArrowRight') go(state.step + 1);
  if (e.key === 'ArrowLeft') go(state.step - 1);
  if (e.key === 'Escape' && state.picked) { state.picked = null; draw(); }
});

let drag = null, moved = false;
const graph = $('graph');
function zoom(by, cx = graph.clientWidth / 2, cy = graph.clientHeight / 2) {
  const z = Math.max(0.5, Math.min(6, state.zoom * by)), f = z / state.zoom;
  state.x = cx - (cx - state.x) * f; state.y = cy - (cy - state.y) * f; state.zoom = z; drawGraph();
}
graph.addEventListener('wheel', (e) => { e.preventDefault(); const r = graph.getBoundingClientRect(); zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
graph.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY, state.x, state.y]; moved = false; });
window.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag[0], dy = e.clientY - drag[1];
  if (!moved && Math.hypot(dx, dy) < 5) return;
  moved = true; state.x = drag[2] + dx; state.y = drag[3] + dy; drawGraph();
});
window.addEventListener('pointerup', () => { drag = null; });
graph.addEventListener('click', () => { if (!moved && state.picked) { state.picked = null; draw(); } });
$('zoomIn').addEventListener('click', () => zoom(1.3));
$('zoomOut').addEventListener('click', () => zoom(1 / 1.3));
$('zoomFit').addEventListener('click', () => { Object.assign(state, { zoom: 1, x: 0, y: 0 }); drawGraph(); });
window.addEventListener('resize', () => { drawGraph(); drawFooter(); });

$('title').textContent = TITLE;
$('slider').max = Math.max(0, notes.length - 1);
$('authorBox').hidden = !notes.some((n) => n.facts?.some((f) => f.hidden));
go(0);
