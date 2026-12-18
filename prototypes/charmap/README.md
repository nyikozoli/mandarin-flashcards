# Character map (prototype)

A map of the 660 words linked through the characters they share, coloured by progress. Not part of the app: it lives here to be tried and discussed before anything moves into `src/`. A published copy is at https://claude.ai/artifact/9X6xjnF9KH4LkkB8xeVPG9.

```
npm run charmap        # writes dist/charmap/data.json and dist/charmap/index.html (about 30 s)
```

Open `dist/charmap/index.html` directly or through the dist preview server.

## Files

| File | What |
|---|---|
| `layout.js` | Reads `data/` through `scripts/cards.js` and works out the map: hubs (characters in two or more headwords; a one-character headword is its own hub), topics, ladder steps (`data/ladder.json` plus the travel pack's), the words each story episode uses (longest match, like `segment()`), the character hints, and two layouts done once here: `p2` (flat force layout, topics anchored on a ring) and `p3` (on the unit sphere, topics anchored on a Fibonacci spiral). Topics are placed so that neighbours share the most characters. |
| `make.js` | Puts `data.json` into `template.html`. |
| `template.html` | The page: canvas drawing, panel, search, traces, progress import. No libraries. |

## What it shows

- Seals are shared characters, dots are words: green known, amber learning, grey new, in the chosen skill. A seal has a green ring when every word with it is known.
- Wide screens with a mouse get the globe (drag or flick to turn, scroll to zoom; tapping turns the globe to face the item); phones get the flat map. The globe borrows from GitHub's and Stripe's homepage globes (halo, horizon, twinkling sunflower dot shell, rising arcs) and from 3d-force-graph (pulses along links).
- Trace: a topic, a ladder step (a path through its words in order, progress in reading and listening as in the app) or a story episode.
- Progress is sample data until the user pastes an export code from the app (Settings → Data → Export progress); it is kept in that browser's localStorage only.

## Known limits

- "Copy these words" stands in for opening a deck: the page cannot reach the app.
- The globe redraws only while something moves: the camera easing, a flick, the idle drift (from 4 to 30 seconds after the last touch, then it settles; never while something is picked or traced), or the pulses for 6 seconds after a pick or trace. When still it draws nothing; reduced motion turns the drift, twinkle and pulses off.
- The canvas has no text alternative of its own; search and the panel lists are the accessible way through. An app version needs a list view.
- Not covered by the self-check, `verify.js` or CI.
