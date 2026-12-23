// The living graph. People are soft cells that breathe, things and places are drawn in light,
// and bonds are threads with feeling moving along them. d3-force moves everything, anime.js times it.

const TAU = Math.PI * 2;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

function seeded(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}

// Picks a drawing for something: the one its note asks for, else one whose name appears in the text.
const WORDS = { letter: 'mail', envelope: 'mail', post: 'mail', house: 'house', home: 'house', kite: 'wind', storm: 'cloud-lightning', weather: 'cloud-lightning', station: 'cloud-lightning', cabinet: 'archive', box: 'archive', office: 'store', shop: 'store', bakery: 'store', locket: 'gem', ring: 'gem', necklace: 'gem', sword: 'sword', gun: 'crosshair', boat: 'ship', ship: 'ship', sea: 'waves', harbour: 'anchor', village: 'anchor', town: 'building-2', city: 'building-2', castle: 'castle', forest: 'trees', wood: 'trees', school: 'school', hospital: 'hospital', church: 'church', notebook: 'notebook-pen', diary: 'notebook-pen', card: 'mail', note: 'sticky-note', napkin: 'sticky-note', phone: 'smartphone', computer: 'monitor', laptop: 'laptop', robot: 'bot', money: 'banknote', gold: 'coins', wish: 'sparkles', dream: 'moon', date: 'calendar-days', day: 'calendar-days', bench: 'armchair', chair: 'armchair', test: 'flask-conical', experiment: 'flask-conical', poison: 'flask-conical', dog: 'dog', cat: 'cat', horse: 'footprints', car: 'car', train: 'train-front', king: 'crown', crown: 'crown', war: 'swords', army: 'swords', secret: 'lock', prophecy: 'eye', magic: 'wand-sparkles', planet: 'orbit', star: 'star', photo: 'image', painting: 'image', music: 'music', song: 'music', ghost: 'ghost', bone: 'bone', skull: 'skull', bird: 'bird', flower: 'flower-2', garden: 'flower-2', mountain: 'mountain', island: 'tree-palm', road: 'map', map: 'map' };
const DEFAULT_ICON = { place: 'map-pin', thing: 'package', group: 'users', idea: 'lightbulb' };
const paths = {};
function iconFor(n) {
  if (ICONS[n.icon]) return n.icon;
  if (n.kind === 'person') return null;
  for (const w of toId(n.name).split('-').reverse()) { const hit = ICONS[w] ? w : ICONS[WORDS[w]] ? WORDS[w] : null; if (hit) return hit; }
  return ICONS[DEFAULT_ICON[n.kind]] ? DEFAULT_ICON[n.kind] : null;
}
const pathOf = (icon) => (paths[icon] ??= new Path2D(ICONS[icon]));

function createLivingGraph(canvas, { onPick, onHover }) {
  const ctx = canvas.getContext('2d');
  const actors = new Map(); // id -> everything needed to draw one node
  let threads = [], color = {}, W = 0, H = 0, picked = null, near = null, lit = null, hot = null, dirty = true, light = false;
  const camera = { x: 0, y: 0, zoom: 1 };
  const motes = Array.from({ length: 70 }, (_, i) => { const r = seeded(`mote${i}`); return { x: r(), y: r(), z: 0.3 + r() * 0.7, s: r() * TAU }; });
  const glows = new Map();

  const world = d3.forceSimulation([])
    .force('apart', d3.forceManyBody().strength((a) => -260 - a.r * 14).distanceMax(520))
    .force('bonds', d3.forceLink([]).id((a) => a.id).distance((l) => 95 + l.source.r + l.target.r).strength((l) => (l.weak ? 0.02 : 0.16)))
    .force('room', d3.forceCollide((a) => a.r + 26).strength(0.8))
    .force('x', d3.forceX(0).strength((a) => a.pull * Math.min(1, H / Math.max(W, 1))))
    .force('y', d3.forceY(0).strength((a) => a.pull))
    .velocityDecay(0.5).stop();

  function readColors() {
    const s = getComputedStyle(document.documentElement);
    for (const k of ['person', 'place', 'other', 'pain', 'ink', 'soft', 'surface', 'secret', 'thread']) color[k] = s.getPropertyValue(`--${k}`).trim();
    light = s.colorScheme === 'light';
    glows.clear(); dirty = true;
  }
  const alpha = (hex, a) => hex + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0');

  function glow(hex) { // Drawn once per colour, then stamped: blurring every frame would be slow.
    if (!glows.has(hex)) {
      const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 128;
      const f = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      f.addColorStop(0, alpha(hex, light ? 0.34 : 0.55)); f.addColorStop(0.4, alpha(hex, light ? 0.12 : 0.18)); f.addColorStop(1, alpha(hex, 0));
      g.fillStyle = f; g.fillRect(0, 0, 128, 128); glows.set(hex, c);
    }
    return glows.get(hex);
  }

  // ---- what to show ----
  function update(mind, { keep = () => true, changed = new Set(), alive = new Set(), instant = false } = {}) {
    const now = new Set(), fresh = [];
    for (const n of mind.nodes) {
      if (!keep(n)) continue;
      now.add(n.id);
      let a = actors.get(n.id);
      if (!a) {
        const rnd = seeded(n.id), friend = mind.bonds.map((b) => (b.from === n.id ? b.to : b.to === n.id ? b.from : null)).map((id) => actors.get(id)).find(Boolean);
        const turn = rnd() * TAU, far = friend ? 60 : 120 + rnd() * 160;
        a = { id: n.id, x: (friend?.x ?? 0) + Math.cos(turn) * far, y: (friend?.y ?? 0) + Math.sin(turn) * far, born: 0, bright: 0, flare: 0, gone: 0, seed: rnd() * 100, waves: [2 + Math.floor(rnd() * 2), 3 + Math.floor(rnd() * 3), 5 + Math.floor(rnd() * 4)], turn: rnd() < 0.5 ? -1 : 1, r: 14, pull: 0.05 };
        actors.set(n.id, a); fresh.push(a);
      }
      const secrets = mind.facts.filter((f) => f.secret && n.id in f.knownBy && inTheDark(mind, f).length).length;
      const dead = n.dead && !alive.has(n.id);
      Object.assign(a, { n, dead, icon: iconFor(n), leaving: false, secrets: n.kind === 'person' ? Math.min(7, secrets) : 0, r: Math.min(44, (n.kind === 'person' ? 17 : 13) + 3.4 * Math.sqrt(n.weight)), pull: 0.035 + 0.05 * n.memory + Math.min(0.05, n.weight / 400) });
      tween(a, { bright: dead ? 0.45 + 0.35 * n.memory : 0.28 + 0.72 * n.memory, gone: dead ? 1 : 0 }, dead ? 2600 : 1200, instant);
    }
    fresh.forEach((a, i) => tween(a, { born: 1 }, 1100, instant, 120 + i * 130, 'outElastic(1, .62)'));
    for (const a of actors.values()) if (!now.has(a.id) && !a.leaving) { a.leaving = true; tween(a, { born: 0 }, 450, instant, 0, 'inQuad', () => { if (a.leaving) { actors.delete(a.id); settle(); } }); }

    const old = new Map(threads.map((t) => [t.key, t]));
    threads = mind.bonds.filter((b) => now.has(b.from) && now.has(b.to)).map((b) => {
      const key = [b.from, b.to].sort().join('|'), t = old.get(key) ?? { key, grown: 0, heat: 0, seed: seeded(key)() * 100 };
      Object.assign(t, { source: b.from, target: b.to, feeling: b.feeling, label: b.label });
      if (t.grown < 1) tween(t, { grown: 1 }, 1400, instant, 350, 'inOutQuad');
      if (changed.has(key)) { t.heat = 1; tween(t, { heat: 0 }, 6500, instant, 600, 'outQuad'); }
      return t;
    });
    settle(instant);
  }

  function settle(instant) {
    world.nodes([...actors.values()]);
    world.force('bonds').links(threads);
    world.alpha(instant ? 1 : 0.55);
    if (instant || calm.matches) { for (let i = 0; i < 260; i++) world.tick(); world.alpha(0); }
    dirty = true;
  }
  function tween(target, to, duration, instant, delay = 0, ease = 'outCubic', onComplete) {
    if (instant || calm.matches) { Object.assign(target, to); dirty = true; onComplete?.(); return; }
    anime.animate(target, { ...to, duration, delay, ease, onComplete, composition: 'replace' });
  }

  function spotlight(ids) {
    lit = ids?.length ? new Set(ids) : null; dirty = true;
    if (lit && !calm.matches) for (const id of lit) { const a = actors.get(id); if (a) { a.flare = 1; anime.animate(a, { flare: 0, duration: 2600, ease: 'outQuad', composition: 'replace' }); } }
  }
  function pick(id) {
    picked = id && actors.has(id) ? id : null;
    near = picked ? new Set([picked, ...threads.flatMap((t) => (t.source.id === picked ? [t.target.id] : t.target.id === picked ? [t.source.id] : []))]) : null;
    dirty = true;
  }

  // ---- drawing ----
  const sway = (a, t) => (calm.matches ? [a.x, a.y] : [a.x + Math.sin(t * 0.5 + a.seed) * 3.2, a.y + Math.cos(t * 0.42 + a.seed * 1.7) * 3.8]);
  const strength = (id) => { const set = near ?? lit; return !set ? 1 : set.has(id) ? 1 : near ? 0.13 : 0.4; };

  function cell(r, a, t, wobble) {
    ctx.beginPath();
    const [k1, k2, k3] = a.waves, steps = 56;
    for (let i = 0; i <= steps; i++) {
      const q = (i / steps) * TAU, s = t * 0.55 * a.turn;
      const d = r * (1 + wobble * (0.5 * Math.sin(k1 * q + s + a.seed) + 0.32 * Math.sin(k2 * q - s * 1.4 + a.seed * 2) + 0.18 * Math.sin(k3 * q + s * 2.1)));
      ctx[i ? 'lineTo' : 'moveTo'](Math.cos(q) * d, Math.sin(q) * d);
    }
    ctx.closePath();
  }

  function drawThread(l, t) {
    const [x1, y1] = sway(l.source, t), [x2, y2] = sway(l.target, t);
    const show = Math.min(l.source.born, l.target.born, 1) * Math.min(strength(l.source.id), strength(l.target.id)) * (near && l.source.id !== picked && l.target.id !== picked ? 0.25 : 1);
    if (show <= 0.01) return;
    const dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy) || 1, bend = Math.sin(l.seed + (calm.matches ? 0 : t * 0.35)) * Math.min(26, d * 0.12);
    const mx = (x1 + x2) / 2 - (dy / d) * bend, my = (y1 + y2) / 2 + (dx / d) * bend;
    const at = (q) => [(1 - q) ** 2 * x1 + 2 * (1 - q) * q * mx + q * q * x2, (1 - q) ** 2 * y1 + 2 * (1 - q) * q * my + q * q * y2];
    const sore = l.feeling < 0, deep = Math.abs(l.feeling) === 2, tint = sore ? color.pain : l.feeling > 0 ? color.person : color.thread;
    const power = show * (0.3 + 0.16 * Math.abs(l.feeling) + 0.5 * l.heat) * (0.45 + 0.55 * Math.min(l.source.bright, l.target.bright));
    ctx.lineWidth = (deep ? 2.4 : 1.4) + l.heat * 1.6;
    ctx.strokeStyle = alpha(tint, power + (light ? 0.2 : 0));
    ctx.beginPath();
    const n = sore ? Math.max(6, Math.round(d / 11)) : 22, end = l.grown;
    for (let i = 0; i <= n; i++) { // Painful bonds are frayed. Everything else is smooth.
      const q = (i / n) * end; let [x, y] = at(q);
      if (sore && i && i < n) { const shake = (i % 2 ? 1 : -1) * (deep ? 4.2 : 2.8) * (calm.matches ? 1 : 0.75 + 0.25 * Math.sin(t * 5 + i * 1.9 + l.seed)); x += (-dy / d) * shake; y += (dx / d) * shake; }
      ctx[i ? 'lineTo' : 'moveTo'](x, y);
    }
    ctx.stroke();
    if (calm.matches || end < 0.99) return;
    const lights = 1 + (deep ? 1 : 0) + (l.heat > 0.1 ? 2 : 0), img = glow(tint);
    for (let i = 0; i < lights; i++) {
      let q = (t * (sore ? 0.07 : 0.11) + i / lights + l.seed) % 1;
      if (sore) q = q < 0.5 ? q : 1 - q; // Feeling sent out in anger never arrives.
      const [x, y] = at(q), s = (deep ? 15 : 11) * (1 + l.heat);
      ctx.globalAlpha = Math.min(1, show * (0.55 + l.heat) * Math.sin(Math.PI * Math.min(1, Math.max(0, q * 1.02))) + 0.05);
      ctx.drawImage(img, x - s, y - s, s * 2, s * 2);
      ctx.fillStyle = tint; ctx.beginPath(); ctx.arc(x, y, deep ? 2.1 : 1.5, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  function drawActor(a, t) {
    const [x, y] = sway(a, t), show = strength(a.id) * Math.min(1, a.born), r = a.r * Math.max(0, a.born), kind = a.n.kind;
    if (show <= 0.01 || r < 0.5) return;
    const tint = color[kind === 'person' ? 'person' : kind === 'place' ? 'place' : 'other'], b = a.bright, breath = calm.matches ? 0 : Math.sin(t * 1.1 + a.seed) * 0.5 + 0.5;
    ctx.save(); ctx.translate(x, y); ctx.globalAlpha = show;
    const halo = r * (2.5 + breath * 0.25 + a.flare * 1.3) * (a.dead ? 0.8 : 1);
    ctx.globalAlpha = show * Math.min(1, b * (a.dead ? 0.35 : 0.85) + a.flare * 0.5);
    ctx.drawImage(glow(tint), -halo, -halo, halo * 2, halo * 2);
    ctx.globalAlpha = show;
    if (a.flare > 0.01) { ctx.strokeStyle = alpha(tint, a.flare * 0.8); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, r * (1.2 + (1 - a.flare) * 1.6), 0, TAU); ctx.stroke(); }

    if (kind === 'person') {
      const body = r * (1 + breath * 0.035), life = 1 - a.gone;
      cell(body, a, t * (life > 0.5 ? 1 : 0.4), 0.12); ctx.fillStyle = color.surface; ctx.fill(); // Threads stop at the skin.
      if (life > 0.02) {
        cell(body * 1.22, a, t * 0.7 + 9, 0.17); ctx.fillStyle = alpha(tint, 0.1 * b * life + 0.03); ctx.fill();
        cell(body, a, t, 0.12);
        const f = ctx.createRadialGradient(-r * 0.25, -r * 0.3, r * 0.1, 0, 0, r * 1.15);
        f.addColorStop(0, alpha(tint, (light ? 0.75 : 0.95) * b * life)); f.addColorStop(0.55, alpha(tint, (light ? 0.5 : 0.5) * b * life)); f.addColorStop(1, alpha(tint, (light ? 0.26 : 0.16) * b * life + 0.04));
        ctx.fillStyle = f; ctx.fill(); ctx.strokeStyle = alpha(tint, 0.4 + 0.6 * b * life); ctx.lineWidth = 1.5; ctx.stroke();
      }
      if (a.gone > 0.02) { // The dead leave an outline, and embers still rising from it.
        cell(body, a, t * 0.4, 0.12); ctx.setLineDash([2, 6]); ctx.lineDashOffset = -t * 3; ctx.strokeStyle = alpha(tint, 0.75 * a.gone); ctx.lineWidth = 1.6; ctx.stroke(); ctx.setLineDash([]);
        for (let i = 0; i < 9; i++) { const q = calm.matches ? i / 9 : (t * 0.09 + i / 9 + a.seed) % 1, ex = Math.sin(i * 2.4 + a.seed + q * 3) * r * 0.75; ctx.fillStyle = alpha(tint, (1 - q) * 0.85 * a.gone); ctx.beginPath(); ctx.arc(ex, r * 0.6 - q * r * 2.6, 1.7 * (1 - q * 0.6), 0, TAU); ctx.fill(); }
      }
      if (a.icon) drawIcon(a.icon, r * 0.95, a.dead ? alpha(tint, 0.9) : light ? color.ink : '#ffffff', 2.4);
      else { ctx.fillStyle = a.dead ? alpha(tint, 0.95) : light ? color.ink : '#ffffff'; ctx.font = `600 ${Math.round(r * 0.95)}px Georgia, serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(initial(a.n.name), 0, r * 0.05); }
    } else {
      const float = calm.matches ? 0 : Math.sin(t * 0.8 + a.seed) * 2.5;
      if (kind === 'place') for (let i = 0; i < 3; i++) { // Places have ground under them.
        const q = calm.matches ? (i + 1) / 3 : (t * 0.13 + i / 3 + a.seed) % 1;
        ctx.strokeStyle = alpha(tint, (1 - q) * 0.6 * b); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(0, r * 0.95, r * (0.4 + q * 1.15), r * (0.12 + q * 0.32), 0, 0, TAU); ctx.stroke();
      }
      ctx.translate(0, float); if (kind !== 'place' && !calm.matches) ctx.rotate(Math.sin(t * 0.45 + a.seed) * 0.07);
      if (a.icon) { drawIcon(a.icon, r * 1.75, alpha(tint, 0.35 + 0.65 * b), 1.7, tint); }
    }
    ctx.restore();

    if (a.secrets && show > 0.3) for (let i = 0; i < a.secrets; i++) { // Each spark is a secret they're keeping.
      const q = (calm.matches ? 0 : t * 0.35 * a.turn) + (i / a.secrets) * TAU + a.seed, sx = x + Math.cos(q) * r * 1.5, sy = y + Math.sin(q) * r * 1.5;
      ctx.globalAlpha = show; ctx.drawImage(glow(color.secret), sx - 9, sy - 9, 18, 18); ctx.fillStyle = color.secret; ctx.beginPath(); ctx.arc(sx, sy, 2.2, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
    }
  }
  function drawIcon(icon, size, stroke, width, fill) {
    const s = size / 24; ctx.save(); ctx.scale(s, s); ctx.translate(-12, -12); ctx.lineCap = ctx.lineJoin = 'round';
    if (fill) { ctx.fillStyle = alpha(fill, light ? 0.14 : 0.12); ctx.fill(pathOf(icon)); }
    ctx.lineWidth = width; ctx.strokeStyle = stroke; ctx.stroke(pathOf(icon)); ctx.restore();
  }
  function initial(name) { const w = name.replace(/^.+['’]s (?=\p{L})/u, '').replace(/^(the|a|an|uncle|aunt|mr|mrs|ms|miss|dr|sir|lady|lord|old|captain)\.? /i, ''); return [...w][0]?.toUpperCase() ?? '?'; }

  function drawNames(list) {
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
    const taken = list.map((a) => { const [x, y] = screen(a), r = a.r * camera.zoom * 0.8; return [x - r, y - r, x + r, y + r, a.id]; });
    for (const a of [...list].sort((p, q) => (q.id === picked) - (p.id === picked) || (lit?.has(q.id) ?? 0) - (lit?.has(p.id) ?? 0) || q.n.weight - p.n.weight)) {
      const show = strength(a.id) * Math.min(1, a.born); if (show < 0.25) continue;
      const text = a.n.name.length > 26 ? `${a.n.name.slice(0, 25)}…` : a.n.name, big = a.n.kind === 'person';
      ctx.font = `${big ? '600 14px' : '13px'} system-ui, "Segoe UI", sans-serif`;
      const w = ctx.measureText(text).width / 2 + 5; let [x, y] = screen(a); const r = a.r * camera.zoom;
      x = Math.max(w + 4, Math.min(W - w - 4, x));
      const spot = [y + r + 22, y - r - 14].find((v) => v > 14 && v < H - 4 && !taken.some((b) => b[4] !== a.id && x - w < b[2] && x + w > b[0] && v - 12 < b[3] && v + 4 > b[1]));
      if (spot === undefined && a.id !== picked && a.id !== hot && !lit?.has(a.id)) continue;
      const v = spot ?? y + r + 22; taken.push([x - w, v - 12, x + w, v + 4, a.id]);
      ctx.globalAlpha = show * (0.62 + 0.38 * a.bright); ctx.strokeStyle = color.surface; ctx.lineWidth = 4; ctx.strokeText(text, x, v); ctx.fillStyle = color.ink; ctx.fillText(text, x, v); ctx.globalAlpha = 1;
    }
  }

  const screen = (a) => [W / 2 + (a.x + camera.x) * camera.zoom, H / 2 + (a.y + camera.y) * camera.zoom];
  let fitted = 1;
  function follow() { // The camera slowly keeps the whole story in view, until someone takes over.
    if (camera.held || !actors.size) return;
    const pad = 58, top = 62; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const a of actors.values()) { x0 = Math.min(x0, a.x - a.r); x1 = Math.max(x1, a.x + a.r); y0 = Math.min(y0, a.y - a.r); y1 = Math.max(y1, a.y + a.r + 44); }
    const zoom = Math.max(0.2, Math.min(1.7, (W - pad * 2) / Math.max(80, x1 - x0), (H - top - pad * 1.5) / Math.max(80, y1 - y0))), ease = calm.matches || !fitted ? 1 : 0.045;
    camera.zoom += (zoom - camera.zoom) * ease; camera.x += (-(x0 + x1) / 2 - camera.x) * ease; camera.y += (top / 2 / zoom - (y0 + y1) / 2 - camera.y) * ease; // The top is kept free for captions.
  }

  function frame(ms) {
    requestAnimationFrame(frame);
    if (document.hidden || !W || (calm.matches && !dirty)) return;
    const t = ms / 1000; dirty = false;
    if (world.alpha() > 0.004) world.tick();
    follow(); fitted = 1;
    const dpr = Math.min(2, devicePixelRatio || 1);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = color.soft;
    for (const m of motes) { const x = ((m.x + (calm.matches ? 0 : t * 0.0035 * m.z)) % 1) * W + camera.x * m.z * 0.12, y = m.y * H + Math.sin(m.s + t * 0.25) * 8 * m.z; ctx.globalAlpha = (light ? 0.18 : 0.3) * m.z * (0.6 + 0.4 * Math.sin(t * 0.8 + m.s)); ctx.beginPath(); ctx.arc(x, y, m.z * 1.3, 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1;
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(camera.zoom, camera.zoom); ctx.translate(camera.x, camera.y);
    const list = [...actors.values()];
    for (const l of threads) if (typeof l.source === 'object') drawThread(l, t);
    for (const a of list.sort((p, q) => p.bright - q.bright)) drawActor(a, t);
    ctx.restore();
    drawNames(list);
  }

  // ---- hands ----
  const place = (e) => { const b = canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const under = (e) => { const [x, y] = place(e); let best = null, close = Infinity; for (const a of actors.values()) { const [ax, ay] = screen(a), d = Math.hypot(ax - x, ay - y); if (d < Math.max(20, a.r * camera.zoom * 1.25) && d < close) { best = a; close = d; } } return best; };
  let hold = null;
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); const a = under(e); hold = { a, x: e.clientX, y: e.clientY, cx: camera.x, cy: camera.y, moved: false }; });
  canvas.addEventListener('pointermove', (e) => {
    if (!hold) { const a = under(e); hot = a?.id ?? null; canvas.style.cursor = a ? 'pointer' : 'grab'; onHover(a?.n ?? null, ...place(e)); dirty = true; return; }
    const dx = e.clientX - hold.x, dy = e.clientY - hold.y;
    if (!hold.moved && Math.hypot(dx, dy) < 5) return;
    hold.moved = true; onHover(null); dirty = true;
    if (hold.a) { const [x, y] = place(e); hold.a.fx = (x - W / 2) / camera.zoom - camera.x; hold.a.fy = (y - H / 2) / camera.zoom - camera.y; world.alpha(Math.max(world.alpha(), 0.3)); if (calm.matches) { hold.a.x = hold.a.fx; hold.a.y = hold.a.fy; } }
    else { camera.held = true; camera.x = hold.cx + dx / camera.zoom; camera.y = hold.cy + dy / camera.zoom; }
  });
  const letGo = (e) => { if (!hold) return; if (hold.a) hold.a.fx = hold.a.fy = null; if (!hold.moved && e.type === 'pointerup') onPick(hold.a?.id ?? null); hold = null; };
  canvas.addEventListener('pointerup', letGo); canvas.addEventListener('pointercancel', letGo);
  canvas.addEventListener('pointerleave', () => { hot = null; onHover(null); });
  function zoom(by, x = W / 2, y = H / 2) {
    const z = Math.max(0.15, Math.min(5, camera.zoom * by)); camera.held = true;
    camera.x += (x - W / 2) * (1 / z - 1 / camera.zoom); camera.y += (y - H / 2) * (1 / z - 1 / camera.zoom); camera.zoom = z; dirty = true;
  }
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.12 : 1 / 1.12, ...place(e)); }, { passive: false });

  function resize() { const dpr = Math.min(2, devicePixelRatio || 1); W = canvas.clientWidth; H = canvas.clientHeight; canvas.width = W * dpr; canvas.height = H * dpr; dirty = true; }
  new ResizeObserver(resize).observe(canvas); resize(); readColors(); requestAnimationFrame(frame);
  return { update, spotlight, pick, zoom, readColors, fit: () => { camera.held = false; dirty = true; }, count: () => actors.size, spots: () => [...actors.values()].map((a) => ({ id: a.id, at: screen(a), r: a.r * camera.zoom })) };
}
