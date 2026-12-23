# ReaderMind

**A memory for long stories.** It remembers a novel or a series the way a reader does, and shows you that mind as a graph.

![A dark, glowing graph of a sample story. A caption tells the current event, and the people in it are lit up](docs/graph.jpg)

Most story tools keep a list of what's true. ReaderMind keeps track of what a **reader** has in their head at any chapter:

- who they've met, and who they've started to forget
- which character knows which secret, and who's still in the dark
- what they're wondering, and what they've stopped wondering about
- what they've guessed, and whether they were right

Move the slider to chapter 3 and you see the story as someone who has only read to chapter 3. Or press **Play** and watch the story happen.

## The graph is alive

- **People breathe.** They get bigger as they matter more, and dimmer as the reader forgets them.
- **Sparks circle anyone keeping a secret,** one for each secret.
- **Bonds that hurt are frayed.** What is sent along them never arrives.
- **The dead become an outline,** with embers still rising.
- **Play tells the story,** one event at a time, with the people in it lit up. The Events tab lists them as they're told, or in the order they really happened.

It opens in dark mode, and there's a light mode too. If your computer is set to reduce motion, the graph stays still.

## Try it

You need [Node.js](https://nodejs.org) 20 or newer. There is nothing else to install.

```
git clone https://github.com/DevdeepSinghBhuee/readermind
cd readermind
npm run demo
```

Open `demo.html` in your browser. It's a six-chapter sample story, and ReaderMind has noticed that the author forgot about somebody.

## Use it on your story

Put your chapters in a folder as `.md` or `.txt` files. Subfolders work for a series, and so does one big file with "Chapter" headings.

```
npm link                       # once, so the readermind command works anywhere
readermind use ollama          # choose who does the reading
readermind read my-novel
readermind view
```

It reads one chapter at a time and carries only a short memory forward, so a series can keep growing without the memory it sends growing with it.

## Full context for an AI, in fewer tokens

An AI doesn't have to reread the whole story every time. It gets a short memory, and that memory says exactly where things are:

```
$ readermind where the key
The key: 2 passages
  @2:5  about page 1  chapter-2.md:11
      …the envelope with her thumb and felt teeth. A key.
  @5:5  about page 3  chapter-5.md:11
      He tore the corner himself and tipped out the key. …

$ readermind passage 5:5
```

`@5:5` means chapter 5, paragraph 5. The AI reads the short memory first (`readermind brief`), then opens only the passages it needs.

- **The memory has a limit.** It's 9,000 characters by default, roughly 2,250 tokens, however long the series gets. `readermind size` compares that with your whole story.
- **Places can't be made up.** The AI copies a few words from the page, and ReaderMind finds them in your text itself. If the words aren't there, the place is thrown away.
- **Page numbers are estimates,** at 275 words a page. Chapter, paragraph and line numbers are exact.
- **It costs tokens once.** Somebody has to read each chapter the first time. After that, only new or changed chapters are read.
- **It's still a summary.** For exact wording, open the passage.

## Who does the reading? You choose

| | Where your story goes |
|---|---|
| `readermind use ollama` (default) | Nowhere. A model on your own computer reads it, using [Ollama](https://ollama.com) |
| `readermind use claude` | To Anthropic, through the [Claude Code](https://claude.com/claude-code) app you're signed in to |
| `readermind prompt` and `readermind add` | Wherever you paste it. This works with any AI |

Everything else, including the graph, the reader's score and the checks, runs on your computer. The graph page is one file, and it's blocked from using the internet.

## For writers

| Command | What it does |
|---|---|
| `readermind mind` | What the reader is thinking right now |
| `readermind who Bram --at 3` | Everything the reader knows about someone by chapter 3 |
| `readermind where the key` | Every page and passage that mentions someone or something |
| `readermind passage 5:5` | Opens just that passage |
| `readermind size` | Compares the memory with the whole story |
| `readermind threads` | Every question: open, answered or nearly forgotten |
| `readermind path Ines to Piet` | How two characters are connected |
| `readermind check` | Dead people walking, people who know too much, forgotten threads |
| `readermind review draft.md` | Checks a new chapter against everything before it |
| `readermind score` | The reader's score, with reasons. Add `--critic` for an AI critic |
| `readermind bible` | Writes a story bible |
| `readermind start "an idea"` | Turns an idea into a first story bible |
| `readermind brief` | A short memory to give an AI before it writes the next chapter |
| `readermind ask "a question"` | Answers from the memory only |

**Secrets only you know.** Mark a fact as `"hidden": true` in a chapter's note. The reader's view leaves it out until the story reveals it, and `readermind view --author` shows both sides.

**Sharing without spoilers.** `readermind view --at 5` leaves everything after chapter 5 out of the file.

**With a coding assistant.** Give it [skills/readermind/SKILL.md](skills/readermind/SKILL.md) and it can do the reading itself.

## How the memory works

Each chapter becomes one small JSON note in your `mind` folder. You can read it and correct it by hand. Playing the notes back up to any chapter rebuilds the reader's mind at that point.

Things fade as chapters pass, and fade more slowly each time they come back. It's a simple rule inspired by how people forget, not a scientific model.

## What it can't do

- It isn't conscious and it doesn't feel anything. It's a careful record of what a reader would carry.
- The notes are only as good as the model that reads. Small local models miss more, so check the important ones.
- The scores are opinions with reasons. They don't predict real reviews.
- The Ollama connection has been tested against a stand-in, and the Claude one hasn't completed a real reading yet. Please open an issue if something breaks.

- Notes made before version 0.3 have no events. Read those chapters again to add them.

## Thanks

The movement comes from [Anime.js](https://animejs.com) and [d3-force](https://github.com/d3/d3-force), and the drawings from [Lucide](https://lucide.dev). They're included, so there is still nothing to install. Their licences are in [src/viewer/vendor/LICENSES.md](src/viewer/vendor/LICENSES.md).

[graphify-novel](https://github.com/Anshler/graphify-novel) got there first with story graphs for writers, and is worth a look if you already use Graphify. ReaderMind is separate code with a different idea at its centre.

## Licence

[MIT](LICENSE). The sample story, *The Blue Letter*, is included under the same licence. This project was built with Claude.
