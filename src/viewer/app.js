const $ = (id) => document.getElementById(id);
const LIMIT = 70; // The most to draw at once. Search, events and names in the panel bring anyone else in.

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (k.includes('-') || k === 'role') node.setAttribute(k, v); else node[k] = v;
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== ''));
  return node;
}
function svg(tag, attrs = {}, text) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  return node;
}

const notes = [...NOTES].sort((a, b) => a.chapter - b.chapter);
const state = { step: -1, author: false, picked: null, tab: 'mind', order: 'told', playing: false, alive: new Set() }; // alive: people who die in this chapter, but not yet
let mind;

const graph = createLivingGraph($('graph'), {
  onPick: (id) => choose(id === state.picked ? null : id),
  onHover: (n, x, y) => {
    const tip = $('tip'); tip.hidden = !n; if (!n) return;
    tip.textContent = `${n.name}${n.dead ? ' (dead)' : ''}. ${n.about} The reader's memory: ${memoryWord(n.memory)}.`;
    const box = tip.parentElement; tip.style.left = `${Math.max(8, Math.min(x + 16, box.clientWidth - tip.offsetWidth - 8))}px`; tip.style.top = `${Math.max(8, Math.min(y + 16, box.clientHeight - tip.offsetHeight - 8))}px`;
  },
});

// ---- moving through the story ----
function draw(instant = false) {
  const note = notes[state.step];
  mind = buildMind(notes, note?.chapter ?? 0, { author: state.author });
  if (!mind.nodes.some((n) => n.id === state.picked)) state.picked = null;
  const want = new Set([state.picked, ...(note?.events ?? []).flatMap((e) => e.who)]);
  const top = new Set([...mind.nodes].sort((a, b) => want.has(b.id) - want.has(a.id) || b.weight * (0.3 + b.memory) - a.weight * (0.3 + a.memory)).slice(0, LIMIT).map((n) => n.id));
  graph.update(mind, { keep: (n) => top.has(n.id), changed: new Set((note?.bonds ?? []).map((b) => [b.from, b.to].sort().join('|'))), alive: state.alive, instant });
  graph.pick(state.picked);
  $('graph').setAttribute('aria-label', `A moving graph of ${mind.nodes.length} people, places and things after chapter ${mind.now}. The People tab lists them all.`);
  $('names').replaceChildren(...mind.nodes.map((n) => el('option', { value: n.name })));
  drawPanel(); drawFooter();
}
function go(step, { tell = true, instant = false } = {}) {
  const next = Math.max(0, Math.min(notes.length - 1, step));
  if (next !== state.step) {
    state.step = next;
    state.alive = new Set(tell && notes[next].events?.length ? (notes[next].changes ?? []).filter((c) => c.dead).map((c) => c.id) : []);
    draw(instant);
  }
  if (tell) return story(next);
}
function choose(id) {
  if (id) { stop(); hush(); }
  state.picked = id; draw(); $('panel').scrollTop = 0;
}

// ---- telling it: a title, then each event, with the people in it lit up ----
let turn = 0;
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
function hush() { turn++; state.alive.clear(); graph.spotlight(null); $('caption').replaceChildren(); }
function say(...lines) {
  const box = $('caption'); box.replaceChildren(...lines);
  if (!calm.matches) anime.animate([...box.children], { opacity: [0, 1], translateY: [14, 0], filter: ['blur(6px)', 'blur(0px)'], duration: 800, delay: anime.stagger(140), ease: 'outCubic' });
}
function showEvent(e) { graph.spotlight(e.who); say(el('p', { className: `say${e.big ? ' big' : ''}`, textContent: e.text })); }
async function story(step) {
  const mine = ++turn, note = notes[step]; if (!note) return false;
  graph.spotlight(null);
  say(note.when ? el('p', { className: 'when', textContent: note.when }) : '', el('p', { className: 'say big', textContent: note.title }));
  await wait(2300);
  for (const e of note.events ?? []) {
    if (mine !== turn) return false;
    const lost = [...state.alive].filter((id) => e === (note.events.find((x) => x.big && x.who.includes(id)) ?? note.events.findLast((x) => x.who.includes(id)) ?? note.events.at(-1)));
    if (lost.length) { lost.forEach((id) => state.alive.delete(id)); draw(); }
    showEvent(e);
    await wait(1700 + e.text.length * 42 + (e.big ? 900 : 0));
  }
  if (mine !== turn) return false;
  graph.spotlight(null); $('caption').replaceChildren();
  return true;
}
async function play() {
  state.picked = null; state.playing = true; drawPlay();
  if (state.step >= notes.length - 1) { state.step = -1; }
  else if (state.step === 0) state.step = -1;
  while (state.playing) {
    const done = await go(state.step + 1);
    if (!done) return;
    if (state.step >= notes.length - 1) break;
  }
  stop();
}
function stop() { if (!state.playing) return; state.playing = false; drawPlay(); }
function drawPlay() {
  $('play').replaceChildren(state.playing ? '❚❚ ' : '▶ ', el('span', { className: 'word', textContent: state.playing ? 'Pause' : 'Play the story' }));
  $('play').setAttribute('aria-label', state.playing ? 'Pause' : 'Play the story');
}

// ---- the panel ----
const nameOf = (id) => mind.nodes.find((n) => n.id === id)?.name ?? id;
const link = (id) => el('button', { className: 'link', type: 'button', textContent: nameOf(id), onclick: () => choose(id) });
function names(ids) {
  return ids.flatMap((id, i) => [i ? (i === ids.length - 1 ? ' and ' : ', ') : '', mind.nodes.some((n) => n.id === id) ? link(id) : nameOf(id)]);
}
const soft = (...x) => el('span', { className: 'soft' }, ...x);
const where = (at) => (at ? `Chapter ${at.chapter}, about page ${at.page}, paragraph ${at.para}: “${at.quote}”` : null);
const place = (at) => (at ? soft(where(at)) : null);
const part = (title, items) => (items.length ? [el('h3', { textContent: title }), el('ul', {}, ...items)] : []);

function factItem(f) {
  const known = Object.keys(f.knownBy), dark = inTheDark(mind, f);
  return el('li', {}, f.text, place(f.at), f.hidden ? soft("The reader hasn't been told this.") : null,
    known.length ? soft('Known by ', ...names(known)) : soft('Nobody in the story knows'),
    dark.length ? soft(...names(dark), dark.length > 1 ? " don't know" : " doesn't know") : null);
}
function scoreCard(title, s) {
  return [el('h3', { textContent: s.score === null ? title : `${title}: ${s.score}/10` }), s.parts.length ? el('ul', { className: 'scores' }, ...s.parts.map((p) => {
    const bar = el('span', { className: 'bar' }, el('i')); bar.firstChild.style.width = `${p.score * 10}%`;
    return el('li', {}, el('div', { className: 'row' }, el('span', { textContent: p.name }), bar, el('b', { textContent: p.score })), soft(p.why));
  })) : null, el('p', { className: 'soft', textContent: s.fix ? `Best: ${s.best} Fix first: ${s.fix}` : s.why })].filter(Boolean);
}

const TABS = { mind: "Reader's mind", events: 'Events', people: 'People' };
function drawPanel() {
  $('tabs').replaceChildren(...Object.entries(TABS).map(([id, name]) => el('button', { type: 'button', role: 'tab', id: `tab-${id}`, 'aria-selected': String(id === state.tab && !state.picked), textContent: name, onclick: () => { state.tab = id; state.picked = null; draw(); $(`tab-${id}`).focus(); } })));
  $('panel').replaceChildren(...(state.picked ? personView(mind.nodes.find((n) => n.id === state.picked)) : { mind: mindView, events: eventsView, people: peopleView }[state.tab]()));
}
function personView(n) {
  const bonds = mind.bonds.filter((b) => b.from === n.id || b.to === n.id);
  return [
    el('button', { type: 'button', className: 'link', textContent: '← Back', onclick: () => choose(null) }),
    el('h2', { textContent: n.name + (n.dead ? ` (died in chapter ${n.diedIn})` : ''), style: 'margin-top:14px' }), el('p', { textContent: n.about }),
    n.status ? el('p', {}, `Now: ${n.status}`, place(n.statusAt)) : '',
    el('p', { className: 'soft', textContent: `In chapter${n.seen.length > 1 ? 's' : ''} ${n.seen.join(', ')}. The reader's memory of ${n.kind === 'person' ? 'them' : 'it'} is ${memoryWord(n.memory)}.` }),
    ...part('Bonds', bonds.map((b) => el('li', {}, link(b.from === n.id ? b.to : b.from), `: ${b.label}`, place(b.history.at(-1).at), b.history.length > 1 ? soft('Before: ' + b.history.slice(0, -1).map((h) => `${h.label} (ch ${h.chapter})`).join(', then ')) : null))),
    ...part('Moments', mind.events.filter((e) => e.who.includes(n.id)).map(eventItem)),
    ...part('Knows', mind.facts.filter((f) => n.id in f.knownBy).map((f) => el('li', {}, f.text, soft(where(f.learnedAt[n.id]) ?? `Since chapter ${f.knownBy[n.id]}`)))),
    ...part("Doesn't know", mind.facts.filter((f) => inTheDark(mind, f).includes(n.id)).map((f) => el('li', {}, f.text))),
    ...part('What the reader wonders', mind.questions.filter((q) => !q.answered && q.about.includes(n.id)).map((q) => el('li', {}, q.text))),
  ].filter(Boolean);
}
function mindView() {
  const open = mind.questions.filter((q) => !q.answered).sort((a, b) => b.memory - a.memory);
  const wondering = (q) => el('li', {}, q.text, soft(`From chapter ${q.first}, ${memoryWord(q.memory)}`), place(q.at));
  return [
    el('div', { className: 'says' }, ...readerSays(mind).map((t) => el('p', { textContent: t }))),
    ...part('Still wondering', open.filter((q) => q.memory >= 0.3).map(wondering)),
    ...part('Nearly forgotten', open.filter((q) => q.memory < 0.3).map(wondering)),
    ...part('Guesses', mind.guesses.map((g) => el('li', {}, g.text, soft(g.result ? `${g.result === 'right' ? '✓ Right' : '✗ Wrong'}: ${g.resultText}` : `${g.sure}% sure`)))),
    ...part('Secrets, and who knows them', mind.facts.filter((f) => f.secret || f.hidden).map(factItem)),
    ...scoreCard("Reader's score so far", readerScore(mind)),
    ...(CRITIC_SCORE && CRITIC_SCORE.chapter <= mind.now ? scoreCard("Critic's score", CRITIC_SCORE) : []),
    ...part('Answered', mind.questions.filter((q) => q.answered).map((q) => el('li', {}, q.text, soft(`Chapter ${q.answered}: ${q.answer}`), place(q.answerAt)))),
  ];
}
function eventItem(e) {
  return el('li', {}, el('button', { type: 'button', className: 'plain', onclick: () => {
    stop(); hush(); state.picked = null; const step = notes.findIndex((n) => n.chapter === e.chapter);
    if (step !== state.step) go(step, { tell: false }); else draw();
    turn++; showEvent(e);
  } }, e.big ? el('b', { className: 'big', textContent: e.text }) : e.text), soft(`Chapter ${e.chapter}${e.when ? `, ${e.when}` : ''}`), e.at ? soft(`About page ${e.at.page}, paragraph ${e.at.para}: “${e.at.quote}”`) : null);
}
// Dates are compared as numbers, so years before 1 and years with five digits still sort properly.
const dateKey = (d) => { const m = d.match(/^(-?\d+)(?:-(\d+))?(?:-(\d+))?$/); if (!m) return Infinity; return Number(m[1]) * 400 + Number(m[2] ?? 0) * 32 + Number(m[3] ?? 0); };
function eventsView() {
  if (!mind.events.length) return [el('p', { textContent: 'No events are written down yet. Read the story again to add them.' })];
  const dated = mind.events.some((e) => e.date), list = [...mind.events];
  if (dated && state.order === 'happened') list.sort((a, b) => (a.date ? dateKey(a.date) : Infinity) - (b.date ? dateKey(b.date) : Infinity) || a.chapter - b.chapter || a.i - b.i);
  const choice = (id, name) => el('label', { className: 'switch' }, el('input', { type: 'radio', name: 'order', checked: state.order === id, onchange: () => { state.order = id; drawPanel(); } }), name);
  return [dated ? el('div', { className: 'order', role: 'radiogroup', 'aria-label': 'Order of events' }, choice('told', 'As it is told'), choice('happened', 'As it happened')) : '', el('ul', {}, ...list.map(eventItem))].filter(Boolean);
}
function peopleView() {
  const heads = { person: 'People', place: 'Places', thing: 'Things', group: 'Groups', idea: 'Ideas' };
  return Object.entries(heads).flatMap(([kind, title]) => part(title, mind.nodes.filter((n) => n.kind === kind).sort((a, b) => b.weight - a.weight).map((n) => el('li', {}, link(n.id), n.dead ? ' (dead)' : '', soft(`${n.about} The reader's memory: ${memoryWord(n.memory)}.`)))));
}

// ---- the timeline ----
function drawFooter() {
  const note = notes[state.step], box = $('line'), W = box.clientWidth || 800, H = box.clientHeight || 66, count = notes.length, words = H > 50;
  $('chapter').textContent = note ? `${note.book ? `${note.book}, ` : ''}${note.chapter}. ${note.title}` : 'Nothing read yet';
  $('feeling').textContent = [note?.when, note?.feeling?.note].filter(Boolean).map((s) => s.replace(/\.$/, '')).join('. ');
  $('back').disabled = state.step <= 0; $('next').disabled = state.step >= count - 1;
  $('slider').value = state.step; $('slider').setAttribute('aria-valuetext', $('chapter').textContent);
  const base = H - (words ? 18 : 4), x = (i) => (count > 1 ? 9 + (i / (count - 1)) * (W - 18) : W / 2), y = (i) => base - 4 - ((notes[i].feeling?.tension ?? 5) / 10) * (base - 14);
  const curve = (n) => { let d = `M${x(0)} ${y(0)}`; for (let i = 1; i < n; i++) { const m = (x(i - 1) + x(i)) / 2; d += `C${m} ${y(i - 1)} ${m} ${y(i)} ${x(i)} ${y(i)}`; } return d; };
  const out = [];
  if (count) for (const [n, cls] of [[count, ''], [state.step + 1, ' read']]) if (n > 0) out.push(svg('path', { class: `area${cls}`, d: `${curve(n)}L${x(n - 1)} ${base}L${x(0)} ${base}Z` }), svg('path', { class: `edge${cls}`, d: curve(n) }));
  const every = Math.ceil(count / Math.max(1, W / 34));
  notes.forEach((n, i) => {
    if (count <= 60) (n.events ?? []).forEach((e, k, all) => out.push(svg('circle', { class: `event${i <= state.step ? ' read' : ''}`, cx: Math.max(4, Math.min(W - 4 - (all.length - 1) * 7, x(i) - (all.length - 1) * 3.5)) + k * 7, cy: base, r: e.big ? 3.4 : 1.9 })));
    if (words && (i % every === 0 || i === state.step)) out.push(svg('text', { class: i === state.step ? 'now' : '', x: x(i), y: H - 1, 'text-anchor': 'middle' }, n.chapter));
  });
  if (note) out.push(svg('circle', { class: 'here', cx: x(state.step), cy: y(state.step), r: 7 }));
  const wide = count > 1 ? (W - 18) / (count - 1) : W;
  notes.forEach((n, i) => { const hit = svg('rect', { class: 'hit', x: x(i) - wide / 2, y: 0, width: wide, height: H }); hit.append(svg('title', {}, `${n.chapter}. ${n.title}`)); hit.addEventListener('click', () => { stop(); go(i); }); out.push(hit); });
  box.replaceChildren(...out);
}

// ---- controls ----
const legend = (color, text) => { const dot = el('i'); dot.style.setProperty('--dot', `var(--${color})`); return el('li', {}, dot, text); };
$('legend').replaceChildren(legend('person', 'People breathe. Bigger means they matter more.'), legend('place', 'Places have ground under them.'), legend('other', 'Things, groups and ideas.'), legend('secret', "Each spark around someone is a secret they're keeping."), legend('pain', 'Frayed red threads hurt. What is sent along them never arrives.'), legend('thread', 'Dim means the reader is forgetting. Embers mean dead.'));
$('slider').addEventListener('input', (e) => { stop(); go(Number(e.target.value)); });
$('back').addEventListener('click', () => { stop(); go(state.step - 1); });
$('next').addEventListener('click', () => { stop(); go(state.step + 1); });
$('play').addEventListener('click', () => { if (state.playing) { stop(); turn++; state.alive.clear(); draw(); } else play(); });
$('author').addEventListener('change', (e) => { state.author = e.target.checked; draw(); });
$('search').addEventListener('input', (e) => {
  const q = toId(e.target.value), n = q.length > 1 && (findNode(mind, q) ?? mind.nodes.find((x) => toId(x.name).startsWith(q)));
  if (n && n.id !== state.picked) choose(n.id);
  if (!q && state.picked) choose(null);
});
document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, button, summary') && !(e.key === 'Escape')) return;
  if (e.key === 'ArrowRight') { stop(); go(state.step + 1); }
  if (e.key === 'ArrowLeft') { stop(); go(state.step - 1); }
  if (e.key === ' ') { e.preventDefault(); $('play').click(); }
  if (e.key === 'Escape' && state.picked) choose(null);
});
$('zoomIn').addEventListener('click', () => graph.zoom(1.3));
$('zoomOut').addEventListener('click', () => graph.zoom(1 / 1.3));
$('zoomFit').addEventListener('click', () => graph.fit());
function setTheme(name) {
  document.documentElement.dataset.theme = name; $('theme').textContent = name === 'dark' ? 'Light mode' : 'Dark mode'; graph.readColors();
  try { localStorage.setItem('readermind-theme', name); } catch { /* Some browsers block this for local files. */ }
}
$('theme').addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));
let saved; try { saved = localStorage.getItem('readermind-theme'); } catch { /* Same. */ }
setTheme(saved === 'light' ? 'light' : 'dark');
window.addEventListener('resize', drawFooter);

$('title').textContent = TITLE;
$('slider').max = Math.max(0, notes.length - 1);
$('authorBox').hidden = !notes.some((n) => n.facts?.some((f) => f.hidden));
drawPlay();
const from = Number(location.hash.slice(1));
if (notes.length) go(from >= 1 ? from - 1 : 0, { instant: false }); else draw(true);
