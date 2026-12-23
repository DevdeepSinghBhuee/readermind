import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { bible, brief, buildMind, check, cleanNote, findNode, inTheDark, memory, path as route, readerSays, readerScore } from '../src/mind.js';
import { cleanCritic, criticPrompt, findJson, ollama, pieces, readChapter, readingPrompt } from '../src/reading.js';
import { finder, mentions, paragraphs } from '../src/passages.js';
import { loadChapters, loadNotes, splitChapters } from '../src/story.js';
import { buildPage } from '../src/view.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const sample = path.join(root, 'examples/the-blue-letter');
const notes = loadNotes(path.join(sample, 'mind'));
const cli = (...args) => execFileSync(process.execPath, [path.join(root, 'bin/readermind.js'), ...args], { encoding: 'utf8' });
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'readermind-'));

test('memory fades, and coming back makes it last longer', () => {
  assert.equal(memory([1], 1), 1);
  assert.ok(memory([1], 6) < 0.3);
  assert.ok(memory([1, 2, 3], 8) > memory([3], 8));
  assert.equal(memory([5], 3), 0);
});

test('the reader only knows what they have read so far', () => {
  const three = buildMind(notes, 3);
  assert.equal(findNode(three, 'Piet'), undefined);
  assert.equal(three.questions.find((q) => q.id === 'who-is-the-girl').answer, undefined);
  assert.equal(buildMind(notes, 4).questions.find((q) => q.id === 'who-is-the-girl').answered, 4);
});

test('it tracks who knows a secret, and who is in the dark', () => {
  const secret = (at) => { const m = buildMind(notes, at); return inTheDark(m, m.facts.find((f) => f.id === 'bram-kept-it')); };
  assert.deepEqual(secret(3), ['ines']);
  assert.deepEqual(secret(5), []);
});

test('hidden facts stay hidden until the reader learns them', () => {
  const n = [
    { chapter: 1, title: 'a', meet: [{ id: 'x', name: 'X', kind: 'person' }], facts: [{ id: 'f', text: 'The butler did it', hidden: true, knownBy: ['x'] }] },
    { chapter: 2, title: 'b', learn: [{ fact: 'f', who: ['reader'] }] },
  ];
  assert.equal(buildMind(n, 1).facts.length, 0);
  assert.equal(buildMind(n, 1, { author: true }).facts.length, 1);
  assert.equal(buildMind(n, 2).facts.length, 1);
});

test('check finds the thread the sample story forgot', () => {
  const found = check(notes);
  assert.equal(found.filter((f) => f.level === 'slip').length, 0);
  assert.ok(found.some((f) => f.level === 'forgotten' && f.text.includes('inspector')));
});

test('check finds the dead walking and people knowing too much', () => {
  const base = [{ chapter: 1, title: 'a', meet: [{ id: 'x', name: 'Xan', kind: 'person' }, { id: 'y', name: 'Yve', kind: 'person' }], facts: [{ id: 'f', text: 'a secret', knownBy: ['x'] }], changes: [{ id: 'x', status: 'dead', dead: true }] }];
  const slips = (extra) => check([...base, { chapter: 2, title: 'b', ...extra }]).filter((f) => f.level === 'slip').length;
  assert.equal(slips({ appear: ['x'] }), 1);
  assert.equal(slips({ appear: ['x'], flashback: ['x'] }), 0);
  assert.equal(slips({ uses: [{ who: 'y', fact: 'f' }] }), 1);
  assert.equal(slips({ learn: [{ fact: 'f', who: ['y'] }], uses: [{ who: 'y', fact: 'f' }] }), 0);
});

test('path finds how two people connect', () => {
  const steps = route(buildMind(notes, 4), 'ines', 'piet');
  assert.equal(steps.length, 2);
  assert.equal(steps.at(-1).to, 'piet');
  assert.equal(route(buildMind(notes, 1), 'ines', 'nobody'), undefined);
});

test('a messy model answer becomes a safe note', () => {
  const before = buildMind(notes, 2, { author: true });
  const { note, warnings } = cleanNote({ meet: [{ name: 'Odile Marchetti', kind: 'wizard' }, null, {}], appear: ['Bram', 'ghost'], bonds: [{ from: 'ines', to: 'ines' }], feeling: { tension: 99 }, questions: 'none', guesses: [{ text: 'g', sure: 'lots' }] }, before, 3, 'Three');
  assert.equal(note.meet[0].id, 'odile');
  assert.equal(note.meet[0].kind, 'person');
  assert.deepEqual(note.appear, ['bram']);
  assert.equal(note.bonds, undefined);
  assert.equal(note.feeling.tension, 10);
  assert.equal(note.guesses[0].sure, 50);
  assert.ok(warnings.some((w) => w.includes('ghost')));
  assert.throws(() => cleanNote([], before, 3));
});

test('chapters are found in folders, in number order, and in one big file', () => {
  const dir = temp();
  for (const [book, ch] of [['book-2', 1], ['book-10', 1], ['book-2', 10], ['book-2', 9]]) {
    fs.mkdirSync(path.join(dir, book), { recursive: true });
    fs.writeFileSync(path.join(dir, book, `chapter-${ch}.md`), `Text ${book} ${ch}`);
  }
  assert.deepEqual(loadChapters(dir).map((c) => c.text), ['Text book-2 1', 'Text book-2 9', 'Text book-2 10', 'Text book-10 1']);
  assert.deepEqual(splitChapters('Chapter One\n\nHello.\n\nChapter Two: Rain\n\nBye.').map((c) => c.title), ['Chapter One', 'Chapter Two: Rain']);
  assert.equal(splitChapters('Just one scene.').length, 1);
});

test('reading a chapter uses the memory, retries bad JSON, and saves a note', async () => {
  const chapter = loadChapters(path.join(sample, 'story'))[2];
  const prompts = [];
  const { note } = await readChapter(chapter, notes, async (p) => { prompts.push(p); return prompts.length === 1 ? 'Sorry!' : '```json\n{"summary":"ok","appear":["bram"]}\n```'; });
  assert.equal(prompts.length, 2);
  assert.ok(prompts[0].includes('[bram] Bram'));
  assert.ok(!prompts[0].includes('Piet'), 'later chapters must not leak into the prompt');
  assert.equal(note.source, chapter.hash);
  assert.deepEqual(findJson('x {"a":1} y'), { a: 1 });
  assert.ok(pieces('a'.repeat(50) + '\n\n' + 'b'.repeat(250), 100).every((p) => p.length <= 102));
});

test('the memory stays small for a series of 500 chapters', () => {
  const long = Array.from({ length: 500 }, (_, i) => ({
    chapter: i + 1, title: `Chapter ${i + 1}`, summary: 'Something happened to someone, and it mattered to everyone else. '.repeat(3),
    meet: [{ id: `p${i}`, name: `Person${i}`, kind: 'person', about: 'Somebody with a long and careful description of who they are.' }],
    bonds: i ? [{ from: `p${i}`, to: `p${i - 1}`, label: 'know each other', feeling: 1 }] : [],
    questions: [{ id: `q${i}`, text: `What will happen to person ${i}?`, about: [`p${i}`] }],
  }));
  const started = performance.now(), m = buildMind(long);
  assert.ok(brief(m, { limit: 9000 }).length <= 9000);
  assert.ok(brief(m, { limit: 9000, include: ['p3'] }).includes('Person3 ('), 'someone from long ago comes back when the chapter names them');
  assert.ok(readingPrompt({ chapter: 501, title: 'x', text: 'Person3 returned.' }, m).includes('[p3] Person3'));
  assert.ok(performance.now() - started < 3000);
});

test('the page is one safe offline file', () => {
  const evil = [{ chapter: 1, title: '</script><img src=x onerror=alert(1)>', meet: [] }];
  const html = buildPage(evil, { title: '<b>$& {{DATA}}</b>' });
  assert.equal(html.match(/<\/script>/g).length, 3);
  assert.ok(html.includes("default-src 'none'"));
  assert.ok(!/src="http|href="http|fetch\(/.test(html));
  assert.ok(!html.includes('\nexport '));
});

test('the commands work, and --at leaves later chapters out of the page', () => {
  const m = path.join(sample, 'mind'), out = path.join(temp(), 'page.html');
  assert.match(cli('who', 'Bram', '--mind', m, '--at', '3'), /regretted/);
  assert.match(cli('check', '--mind', m), /inspector/);
  assert.match(cli('threads', '--mind', m), /Answered/);
  assert.match(cli('path', 'Ines', 'to', 'Piet', '--mind', m), /Piet Aalders/);
  assert.match(cli('prompt', path.join(sample, 'story'), '2'), /KITE|Kite Weather/);
  cli('view', '--mind', m, '--at', '3', '--out', out);
  assert.ok(!fs.readFileSync(out, 'utf8').includes('Piet'));
  const bad = spawnSync(process.execPath, [path.join(root, 'bin/readermind.js'), 'who', 'Piet', '--mind', m, '--at', '2'], { encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /hasn't met/);
  assert.match(bible(buildMind(notes)), /## Who knows what/);
  assert.ok(readerSays(buildMind(notes, 3)).some((l) => l.includes("doesn't")));
});

test('the reader score comes with reasons, and drops when a thread is forgotten', () => {
  assert.equal(readerScore(buildMind(notes, 2)).score, null);
  const full = readerScore(buildMind(notes));
  assert.ok(full.score > 5 && full.score <= 10);
  assert.ok(full.parts.every((p) => p.score >= 0 && p.score <= 10 && p.why));
  const payoff = (n) => readerScore(buildMind(n)).parts.find((p) => p.name === 'Payoff').score;
  const fixed = [...notes.slice(0, 5), { ...notes[5], answers: [...notes[5].answers, { question: 'inspector', text: 'No.' }] }];
  assert.ok(payoff(fixed) > payoff(notes));
});

test('the critic is cleaned up, and an empty answer is refused', () => {
  const c = cleanCritic({ parts: [{ name: 'Plot', score: 14, why: 'x' }, { name: 'Vibes', score: 1 }], best: 'b', fix: 'f' }, 6);
  assert.equal(c.score, 10);
  assert.equal(c.parts.length, 1);
  assert.throws(() => cleanCritic({}, 6));
  assert.match(criticPrompt(buildMind(notes)), /Ines Calder/);
});

test('it can read through Ollama', async () => {
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = ''; req.on('data', (d) => { body += d; }).on('end', () => { seen.push([req.url, body]); res.end(JSON.stringify(req.url === '/api/tags' ? { models: [{ name: 'tiny' }] } : { response: '{"summary":"fine","appear":["ines"]}' })); });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  try {
    const reader = await ollama({ host: `http://127.0.0.1:${server.address().port}` });
    const { note } = await readChapter(loadChapters(path.join(sample, 'story'))[1], notes, reader.ask);
    assert.equal(note.summary, 'fine');
    assert.equal(JSON.parse(seen[1][1]).model, 'tiny');
  } finally { server.close(); server.closeAllConnections(); }
});

test('the choice of AI is saved, and bad choices are refused', () => {
  const m = temp();
  assert.match(cli('use', 'claude', '--model', 'haiku', '--mind', m), /sent to Anthropic/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(m, 'settings.json'), 'utf8')), { with: 'claude', model: 'haiku' });
  assert.match(cli('use', 'ollama', '--mind', m), /nothing leaves/);
  assert.equal(spawnSync(process.execPath, [path.join(root, 'bin/readermind.js'), 'use', 'magic', '--mind', m]).status, 1);
});

test('a quote is found in the text, and an invented one is thrown away', () => {
  const chapter = loadChapters(path.join(sample, 'story'))[2], find = finder(chapter), before = buildMind(notes, 2, { author: true });
  assert.equal(find('“I  KNOW. I should have given it to her').para, 4);
  assert.equal(find('Bram confessed to everything'), undefined);
  assert.equal(find('the'), undefined);
  const { note, warnings } = cleanNote({ facts: [{ id: 'a', text: 'real', quote: 'rusted shut' }, { id: 'b', text: 'fake', quote: 'Bram burned the letter', page: 99 }] }, before, 3, '', find);
  assert.equal(note.facts[0].at.para, 3);
  assert.equal(note.facts[1].at, undefined);
  assert.equal(note.facts[1].page, undefined);
  assert.equal(warnings.length, 1);
});

test('every place in the sample story is really there', () => {
  const chapters = loadChapters(path.join(sample, 'story'));
  let count = 0;
  JSON.stringify(notes, (key, value) => {
    if (key === 'at') { count++; assert.deepEqual(finder(chapters[value.chapter - 1])(value.quote), value); }
    return value;
  });
  assert.ok(count > 20);
});

test('lines, paragraphs and pages are counted properly', () => {
  const dir = temp(), long = 'word '.repeat(300).trim();
  const file = `# My book\r\n\r\n## Chapter 1\r\n\r\nFirst.\r\n\r\n${long}\r\n\r\n## Chapter 2\r\n\r\nHe met Mr. O'Neil (again).\r\nSame paragraph.\r\n\r\nLast.`;
  fs.writeFileSync(path.join(dir, 'book.md'), file);
  const [one, two] = loadChapters(dir), lines = file.split('\r\n');
  assert.deepEqual(paragraphs(one).map((p) => [p.para, p.page]), [[1, 1], [2, 1]]);
  assert.deepEqual(paragraphs(two).map((p) => [p.para, p.page]), [[1, 2], [2, 2]]);
  for (const p of [...paragraphs(one), ...paragraphs(two)]) assert.ok(lines[p.line - 1].startsWith(p.text.split('\n')[0]));
  assert.equal(mentions([one, two], ["O'Neil (again)"]).length, 1);
  assert.equal(mentions([one, two], ['wor']).length, 0, 'whole words only');
  for (const book of ['book-1', 'book-2']) { fs.mkdirSync(path.join(dir, 's', book), { recursive: true }); fs.writeFileSync(path.join(dir, 's', book, '1.md'), long); }
  assert.deepEqual(loadChapters(path.join(dir, 's')).map((c) => paragraphs(c)[0].page), [1, 1], 'pages start again in each book');
});

test('where, passage and size work, and never read past --at', () => {
  const at = ['--mind', path.join(sample, 'mind'), '--story', path.join(sample, 'story')];
  assert.match(cli('where', 'the', 'key', ...at), /@5:5 .*chapter-5\.md:11/);
  assert.doesNotMatch(cli('where', 'the', 'key', '--at', '3', ...at), /@5:5/);
  assert.match(cli('passage', '4:2', ...at), /The red one said ODILE/);
  assert.match(cli('size', ...at), /tokens/);
  const run = (...a) => spawnSync(process.execPath, [path.join(root, 'bin/readermind.js'), ...a, ...at], { encoding: 'utf8' });
  assert.equal(run('passage', '4:2', '--at', '3').status, 1);
  assert.equal(run('passage', '4:99').status, 1);
  assert.equal(run('passage', 'four').status, 1);
});

test('add checks quotes against the story, and remembers where it is', () => {
  const m = temp(), answer = path.join(m, 'answer.json');
  fs.writeFileSync(answer, JSON.stringify({ meet: [{ name: 'Ines Calder', kind: 'person' }], questions: [{ id: 'q', text: 'Who?', quote: 'the girl with the red kite' }] }));
  cli('add', '1', answer, '--mind', m, '--story', path.join(sample, 'story'));
  assert.equal(loadNotes(m)[0].questions[0].at.para, 2);
  assert.match(cli('where', 'inspector', '--mind', m), /@1:6/);
  cli('use', 'ollama', '--mind', m);
  assert.match(cli('brief', '--mind', m), /@1:2/);
  assert.match(cli('passage', '1:2', '--mind', m), /red kite/);
});

test('events are cleaned, kept in order and hidden until the reader gets there', () => {
  const raw = { events: [{ text: 'Ines arrives.', who: ['ines', 'nobody-real'], big: true, date: '1996-02' }, { text: '' }, { text: 'It snows.', who: ['ines'], date: 'last week' }], meet: [{ id: 'ines', name: 'Ines', kind: 'person', about: 'x', icon: '<b>' }] };
  const { note } = cleanNote(raw, buildMind([]), 1, 'One');
  assert.deepEqual(note.events, [{ text: 'Ines arrives.', who: ['ines'], big: true, date: '1996-02' }, { text: 'It snows.', who: ['ines'] }]);
  assert.equal(note.meet[0].icon, undefined);
  assert.ok(buildMind(notes, 3).events.every((e) => e.chapter <= 3 && e.at));
  assert.equal(buildMind(notes).events.length, 16);
});

test('every drawing starts and ends as a real path', () => {
  const icons = JSON.parse(fs.readFileSync(path.join(root, 'src/viewer/vendor/icons.json'), 'utf8'));
  for (const [name, d] of Object.entries(icons)) assert.ok(/^M/.test(d) && !/NaN|undefined/.test(d), name);
});
