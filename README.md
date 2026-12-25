# Stretch

A whiteboard that never runs out. React, TypeScript and a canvas. There's no server and no accounts: it's plain files you can host anywhere.

## Put it online

The `dist` folder is already built and ready.

- **Quickest:** drag the `dist` folder onto [app.netlify.com/drop](https://app.netlify.com/drop).
- **Vercel, Netlify or Cloudflare Pages from a repository:** build command `npm run build`, output folder `dist`.
- **Your own hosting:** upload what's inside `dist`. It works at the root of a domain or in any folder.

Host it over https. Opening `dist/index.html` by double-clicking won't work, because browsers block it.

## Work on it

You need [Node.js](https://nodejs.org) 20.19 or newer.

```
npm install
npm run dev
```

`npm test` runs the checks. `npm run build` checks the types and rebuilds `dist`.

## Where things are saved

Everything saves by itself, **in the browser it was drawn in**. It isn't sent anywhere, so it won't appear on another device, and clearing that browser's site data deletes it. Menu > Save the board to a file makes a copy you can keep or open somewhere else. If the board is open in two tabs, each shows the other's changes after a refresh.

## How it's laid out

| File | What's in it |
|---|---|
| `src/model.ts` | What a mark is, plus finding, rubbing out, tidying shapes, and checks on opened files |
| `src/ink.ts` | How each pen looks, on canvas and in SVG |
| `src/board.ts` | The engine: camera, input, undo, sheets and drawing the screen |
| `src/db.ts` | Saving in the browser (IndexedDB) |
| `src/files.ts` | PNG, SVG and board files |
| `src/ui/` | The React interface: tray, sheet tabs, map, menu |

To change the colours, edit `COLORS` in `src/ui/Tray.tsx`. For pen sizes, edit `SIZES` in `src/board.ts`. The furthest you can go from the start is `FAR` in `src/model.ts`: 100 billion units each way.

## Safety

React escapes everything it shows, and words are escaped again in SVG exports. Opened board files are checked field by field, and anything unexpected is dropped. A Content Security Policy in `index.html` blocks scripts from elsewhere.
