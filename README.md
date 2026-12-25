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

Over HTTPS the app also works offline after the first visit. When you change files, raise the number in `CACHE` in `sw.js`.

## Where things are

| Path | What it holds |
|---|---|
| `js/engine.js` | All the mathematics, with no page code. The Mac app mirrors it. |
| `js/*-view.js` | One file per section |
| `data/content.json` | Hexagrams, number sets, events, story and sources. Shared with the Mac app. |
| `fonts/` | The two typefaces and their SIL Open Font Licenses |
| `test/` | Engine tests and independently computed reference values |

Settings, casts and your own events stay in your browser. The site loads nothing from anywhere else. Its two typefaces, Figtree and Marcellus, are in `fonts/` with their licences.

The Story section lists the sources behind the app.
