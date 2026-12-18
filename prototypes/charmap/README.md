# Character map (prototype)

A map of the 660 words linked through the characters they share, coloured by progress. The app has its own version now (`src/js/12f-charmap.js`, see the main README); this page stays as a place to try ideas, and reads the same positions (`data/charmap.json`, from `npm run charmap-layout`). A copy is at https://claude.ai/artifact/9X6xjnF9KH4LkkB8xeVPG9.

```
npm run charmap        # writes dist/charmap/data.json and dist/charmap/index.html (a few seconds)
```

Open `dist/charmap/index.html` directly or through the dist preview server.

## Files

| File | What |
|---|---|
| `layout.js` | Reads `data/` through `scripts/cards.js` and works out the map: hubs (characters in two or more headwords; a one-character headword is its own hub), topics, ladder steps (`data/ladder.json` plus the travel pack's), the words each story episode uses (longest match, like `segment()`), the character hints, and the positions `p2` and `p3`, read from `data/charmap.json` (made by `scripts/charmap.js`, shared with the app). |
| `make.js` | Puts `data.json` into `template.html`. |
| `template.html` | The page: canvas drawing, panel, search, traces, progress import. No libraries. |

## What it shows

- Seals are shared characters, dots are words: green known, amber learning, grey new, in the chosen skill. A seal has a green ring when every word with it is known.
- Wide screens with a mouse get the globe (drag or flick to turn, scroll to zoom; tapping turns the globe to face the item); phones get the flat map. The globe borrows from GitHub's and Stripe's homepage globes (halo, horizon, twinkling sunflower dot shell, rising arcs) and from 3d-force-graph (pulses along links).
- Trace: a topic, a ladder step (a path through its words in order, progress in reading and listening as in the app) or a story episode.
- Progress is sample data until the user pastes an export code from the app (Settings → Data → Export progress); it is kept in that browser's localStorage only.

## Known limits

- "Copy these words" stands in for opening a deck: the page cannot reach the app (the app's own map opens a deck).
- The globe redraws only while something moves: the camera easing, a flick, the idle drift (from 4 to 30 seconds after the last touch, then it settles; never while something is picked or traced), or the pulses for 6 seconds after a pick or trace. When still it draws nothing; reduced motion turns the drift, twinkle and pulses off.
- The canvas has no text alternative of its own; search and the panel lists are the accessible way through (the app adds a list of all seals).
- Not covered by the self-check, `verify.js` or CI (the app's map is).
