// Copies the three small open-source libraries the graph page uses into src/viewer/vendor,
// so nobody has to install anything. Only needed when updating them:
//   npm i --no-save --ignore-scripts animejs@4 d3-force@3 d3-quadtree@3 d3-dispatch@3 d3-timer@3 lucide-static
//   node scripts/vendor.mjs node_modules
import fs from 'node:fs';
import path from 'node:path';

const from = process.argv[2] ?? 'node_modules', to = new URL('../src/viewer/vendor/', import.meta.url);
const read = (...p) => fs.readFileSync(path.join(from, ...p), 'utf8');
const save = (name, text) => fs.writeFileSync(new URL(name, to), text.replace(/^\/\/# sourceMappingURL.*$/gm, '').trim() + '\n');

save('anime.min.js', read('animejs/dist/bundles/anime.umd.min.js'));
save('d3-force.min.js', ['d3-dispatch', 'd3-timer', 'd3-quadtree', 'd3-force'].map((p) => read(p, 'dist', `${p}.min.js`).trim()).join('\n'));

const names = `anchor apple archive armchair axe baby banknote bed bell bike bird bomb bone book book-open bot briefcase brain building-2 bus cake calendar-days camera candle car castle cat chess-knight church clock cloud-lightning coffee coins compass cookie cross crosshair crown dice-5 dna dog door-open drama droplet ear egg eye factory feather file-text film fingerprint fish flag flame flask-conical flower-2 footprints gamepad-2 gavel gem ghost gift glasses globe guitar hammer hand-heart headphones heart heart-crack hospital hourglass house image infinity key keyboard lamp landmark laptop leaf lightbulb lock mail map map-pin medal megaphone mic monitor moon mountain music newspaper notebook-pen orbit package palette pause pen-tool phone piano pickaxe pill pizza plane puzzle radio rocket sailboat scale school scissors scroll shield ship shirt shovel skull smartphone snowflake sparkles sprout star stethoscope sticky-note store sun sunrise sword swords syringe target tent ticket timer tower-control train-front tree-palm trees trophy tv umbrella users utensils venetian-mask video wallet wand-sparkles watch waves wheat wind wine wrench zap`.split(/\s+/);
const num = (tag, key, other = 0) => Number(tag.match(new RegExp(`\\s${key}="([^"]+)"`))?.[1] ?? other);
function toPath(svg) {
  return [...svg.matchAll(/<(path|rect|circle|ellipse|line|polyline|polygon)\b([^>]*)\/>/g)].map(([, kind, tag]) => {
    const n = (k, o) => num(tag, k, o), text = (k) => tag.match(new RegExp(`\\s${k}="([^"]+)"`))[1];
    if (kind === 'path') return text('d').replace(/^m\s*(-?[\d.]+)[\s,]*(-?\d*\.?\d+)\s*(?=(.?))/, (_, x, y, next) => `M${x} ${y}${/[-.\d]/.test(next) ? 'l' : ''}`); // Every shape starts from its own corner.
    if (kind === 'line') return `M${n('x1')} ${n('y1')}L${n('x2')} ${n('y2')}`;
    if (kind === 'polyline' || kind === 'polygon') return `M${text('points').trim()}${kind === 'polygon' ? 'Z' : ''}`;
    if (kind === 'rect') {
      const [x, y, w, h] = [n('x'), n('y'), n('width'), n('height')], r = Math.min(n('rx', n('ry')), w / 2, h / 2);
      return `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}Z`;
    }
    const rx = n('rx', n('r')), ry = n('ry', n('r')), cx = n('cx'), cy = n('cy');
    return `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`;
  }).join('');
}
const icons = {}, missing = [];
for (const name of names) {
  const file = path.join(from, 'lucide-static/icons', `${name}.svg`);
  if (fs.existsSync(file)) icons[name] = toPath(fs.readFileSync(file, 'utf8')); else missing.push(name);
}
save('icons.json', JSON.stringify(icons, null, 0).replace(/","/g, '",\n"'));
const version = (p) => JSON.parse(read(p, 'package.json')).version;
save('LICENSES.md', ['animejs', 'd3-force', 'd3-dispatch', 'd3-quadtree', 'd3-timer', 'lucide-static'].map((p) => `# ${p} ${version(p)}\n\n${read(p, fs.readdirSync(path.join(from, p)).find((f) => /^LICENSE/i.test(f))).trim()}`).join('\n\n---\n\n'));
console.log(`${Object.keys(icons).length} drawings.${missing.length ? ` Not found: ${missing.join(', ')}` : ''}`);
