# Time wave zero, web version

An explorer for Terence McKenna's Timewave Zero, the I Ching and the mathematics around them. It is plain HTML, CSS and JavaScript, with no build step and no libraries.

## Try it here

Node 20 or later:

    npm start      # then open http://localhost:4173
    npm test       # checks the mathematics against published tables

Opening `index.html` straight from a folder does not work, because browsers block JavaScript modules there.

## Put it online

Upload this folder to any static host. Everything uses relative paths, so it also works in a subfolder.

- Netlify or Cloudflare Pages: drag the folder onto a new site, or point it at a repository. No build command.
- GitHub Pages: push the folder to a repository and turn on Pages.

`serve.mjs`, `package.json`, `test/` and this file are only for development and can be left out.

Over HTTPS the app also works offline after the first visit, except for casts from live sources. Open-Meteo's free service is for non-commercial sites only. When you change files, raise the number in `CACHE` in `sw.js`.

## Where things are

| Path | What it holds |
|---|---|
| `js/engine.js` | All the mathematics, with no page code. The Mac app mirrors it. |
| `js/*-view.js` | One file per section |
| `data/content.json` | Hexagrams, number sets, events, story and sources. Shared with the Mac app. |
| `data/iching.json` | The judgement, image and lines of all 64 hexagrams, in Chinese and plain English. Shared with the Mac app. |
| `js/cast-panel.js`, `js/reading.js` | Casting, the questions before a reading, and the reading itself |
| `js/journal-file.js` | Saving a copy of the journal and restoring it. The Mac app uses the same file. |
| `js/pair-game.js` | The pairing game |
| `js/sources.js` | Where the randomness for a cast can come from |
| `fonts/` | The two typefaces and their SIL Open Font Licenses |
| `test/` | Engine tests and independently computed reference values |

Settings, readings and your own events stay in your browser. The page itself loads nothing from anywhere else. Only when you cast from a live source does your browser ask that service directly (Open-Meteo, RANDOM.ORG, the US Geological Survey, NOAA or NIST). Your question is never sent. If you ask RANDOM.ORG for the numbers of a day or for a word, it is sent that day or a scrambled code of the word, not the word itself. What you hoped for and how your tests went stay in your journal, in this browser. They leave it only if you save a copy of the journal, which is a plain file that anyone who has it can read. If part of the journal can ever not be read, it is kept as it was and the journal page says so, instead of starting again without it. Its two typefaces, Figtree and Marcellus, are in `fonts/` with their licences.

The Story section lists the sources behind the app.
