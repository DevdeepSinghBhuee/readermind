// Packs the notes and the viewer into one web page that works offline.
import fs from 'node:fs';

const here = (name) => fs.readFileSync(new URL(name, import.meta.url), 'utf8');
const safe = (value) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function buildPage(notes, { title = 'My story', critic = null } = {}) {
  const parts = {
    TITLE: esc(title),
    STYLE: here('./viewer/style.css'),
    DATA: `const TITLE = ${safe(title)}; const NOTES = ${safe(notes)}; const CRITIC_SCORE = ${safe(critic)};`,
    ICONS: `const ICONS = ${safe(JSON.parse(here('./viewer/vendor/icons.json')))};`,
    ANIME: here('./viewer/vendor/anime.min.js'),
    FORCE: here('./viewer/vendor/d3-force.min.js'),
    LIVING: here('./viewer/living.js'),
    MIND: here('./mind.js').replace(/^export /gm, ''),
    APP: here('./viewer/app.js'),
  };
  return here('./viewer/page.html').replace(/\{\{(\w+)\}\}/g, (_, key) => parts[key]);
}
