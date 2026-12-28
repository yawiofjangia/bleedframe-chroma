# Bleedframe — Chroma Awards Season 2 edition

Experimental & Open Format. A palette-thief in a living gallery: steal a color and the **whole world forgets it** while you gain its ability. Final run: carry the last color out of a near-monochrome ruin.

Originally made for OpenGame Game Jam #1; this copy is the Chroma Awards Season 2 polish (adaptive score, curator captions, credits).

## Controls

| Key | Action |
|---|---|
| WASD / Arrows | Move |
| E | Cut painting / interact / cart / prism |
| F | Ability (burn wax / sprout vine or cover) |
| Shift | Tide dash (after stealing blue) |
| P | Pause |
| M | Mute |
| H | Credits / help overlay |
| R | Restart room (in play) / reset save (title) / play again (win) |
| Enter | Start / continue |

## Build & test

```bash
npm install
npm test             # Node smoke tests (palette, score layers, captions, rooms, win path)
npm run build        # → dist/ (static, offline-first)
npm run dev          # local Vite server
npm run qa           # headless title→win via real keys; shots in review-shots-chroma/
npm run trailer      # real-gameplay capture → ../bleedframe-trailer.mp4
npm run thumbnail    # diptych → ../thumbnail-1920x1080.png and 1280x720
```

Open `dist/index.html` or `npm run preview`. No backend, no login, no runtime network assets. Optional curator VO files are listed in `public/audio/curator-manifest.json` (empty in this build) so missing MP3s never 404.

### Screenshot / debug URL params

- `?state=full` — R1 full palette, paused
- `?state=nored` — R1 with red stolen, paused
- `?state=mono` — R1 all four stolen (near-monochrome), paused
- `?autotest=1` — steals all colors and triggers win path

### Test hooks

```js
window.__BLEEDFRAME__.steal('red')
window.__BLEEDFRAME__.state()
window.__BLEEDFRAME__.teleport('r2', 100, 200)
window.__BLEEDFRAME__.setPalette(0b1111)
```

## Design matrix (4 colors, no 5th)

| Color | World loss | Ability | Score layer |
|---|---|---|---|
| **Red** (vermillion, triangle, stripes, low pitch) | Reds → grey-brown; guards **red-blind** on red carpet | **EMBER** — burn wax seals `[F]` | Low pulse / strings |
| **Blue** (ultramarine, droplet, waves, mid) | Blues drain; deep water → shallow | **TIDE STEP** — dash `[Shift]` | Arpeggio |
| **Green** (viridian, leaf, dots, higher) | Greens drain; plants wither (lose cover) | **SPROUT** — bush cover / vine bridge `[F]` | Pluck / woodwind |
| **Ivory** (light, star, rings, highest) | Lights die; scene darkens | **LANTERN** — aura reveals hidden marks | High bell / shimmer |

Finale: near-silence + heartbeat/alarm. Win restores the ivory layer. Shape + pattern + pitch stay readable after hue loss.

## Rooms

1. **Entry Gallery (`r1`)** — cut red within ~30s, carpet stealth (main + lower lane), burn seal, cart escape
2. **Blue Wing (`r2`)** — water → shallows, tide-dash gap, carpet alcove, guard + detection
3. **Flooded Annex (`r2b`)** — RED+BLUE ability pair: flooded shallows, tide-dash gap, carpet stealth past guard, burn wax seal, cart escape
4. **Green & Ivory Wing (`r3`)** — sprout past guards, vine bridge, lantern path marks
5. **Monochrome Ruin (`r4`)** — take prism → alarm phase, escape using all 4 abilities (ember burn, tide dash, sprout cover, lantern marks) to cart → win

## Architecture

- **Palette** = bitfield (`palette.js`) + ability flags; world colors resolve through a **precomputed** role→hex map (cached per mask). No per-pixel full-screen processing each frame.
- **Rooms** = data in `src/rooms.js` (walls, paintings, guards, hazards, cart).
- **Score** = `score.js` pure layer map + WebAudio synth in `audio.js` (no sample library).
- **Curator** = on-screen captions always; MP3 slots if listed in the local manifest.
- Canvas 2D + Vite + vanilla JS; `localStorage` save (`bleedframe_save_v1`, new keys fall back cleanly).
- DPR capped at 2; delta-time clamped to 50ms.

## Credits / AI disclosure

- **Muse + Cursor** — design, code, and art direction
- **WebAudio synth** — adaptive four-layer score (no sample library)
- **ElevenLabs** — optional curator voice; **not used in this build** (no `curator-*.mp3` files). Free-tier generation notes: `../ELEVENLABS-SCRIPT.md`
- Made for **Chroma Awards Season 2**. Originally made for OpenGame Game Jam #1 (2026).
