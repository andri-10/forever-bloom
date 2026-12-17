# Forever Bloom

> *I will always love you.*
> A thousand words, a hundred languages, one feeling.

**Forever Bloom** is a digital bouquet: red and pink roses, white and pink tulips, and soft peonies, with leaves, stems, a paper wrap and a rose-gold ribbon. Every surface is written in glowing words: about 14,000 phrases saying **“I love you” in 123 languages**, each in its own script, laid line by line along the curved 3D petals.

Open it on a phone and it turns slowly in the dark. Drag to turn it, pinch to come close enough to read, and tap any word to see which language it is.

---

## Experience

- **Opening bloom:** thousands of words swirl in from the dark and settle onto the petals. Then the flowers' glass bodies light up.
- **Holographic sculpture:** additive, iridescent words over faint glass petals with rim light, a soft bloom, a slow heartbeat glow, drifting sparkles and falling petals.
- **Readable up close:** pinch or scroll toward any petal. Zoom follows your fingers or cursor, and the bloom softens as you get closer so the words stay sharp.
- **Tap a word:** a small glass card shows the phrase, its language and its meaning.
- **Gentle motion:** auto-rotation pauses while you touch it and eases back in afterwards. Camera movement has inertia. The ↺ button brings back the original view.
- **Accessible:** respects `prefers-reduced-motion` (no auto-rotation, falling petals or pulsing). The canvas has a description and can be used from the keyboard: arrows turn, `+`/`-` zoom, `Enter` reads a random word, `R` resets.

## Languages

There are 123 languages, each with a different phrase, written in their own scripts: Latin, Greek, Cyrillic, Arabic, Hebrew, Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Tamil, Telugu, Kannada, Malayalam, Sinhala, Thai, Lao, Khmer, Burmese, Georgian, Armenian, Ethiopic, Japanese, Korean, and Simplified and Traditional Chinese.

The list is in [`src/data/translations.json`](src/data/translations.json). Each phrase is a common, natural way to say it. Where several forms exist, the familiar one is used. Languages that would only repeat another language's phrase were left out, so every phrase in the bouquet is unique.

## How it works

| Piece | What it does |
| --- | --- |
| `src/bouquet/surfaces.ts` | Parametric surfaces: a curved petal (tilt, reflex curl, lateral cupping, ruffles), a tube for stems, a pleated paper wrap and a ribbon strip. |
| `src/bouquet/flowers.ts` | Roses (22 golden-angle spiral petals plus sepals), tulips (two whorls of three), peonies (36 ruffled petals) and leaves. |
| `src/bouquet/bouquet.ts` | Arranges 14 blooms on a dome, routes the stems through the tie, and adds the leaves, wrap and bow. Seeded, so it looks the same on every visit. |
| `src/bouquet/layout.ts` | Writes text onto each surface: rows are spaced by arc length, phrases are fitted to each row, and every quad is oriented to the local tangent frame. A shuffled deck keeps every language evenly represented. |
| `src/text/atlas.ts` | Draws each phrase once into a single mip-mapped canvas texture. The browser's own text engine does the shaping (Arabic joining, Indic conjuncts, Khmer subscripts, RTL). |
| `src/render/textMesh.ts` | Draws every phrase in **one instanced draw call**, with a custom shader for the opening animation, iridescence, scanline shimmer, depth cues, the heartbeat and tap highlighting. Back faces are mirrored so words read correctly from both sides. |
| `src/render/surfaceMesh.ts` | Merged "glass" meshes for every petal, leaf and fold. They write depth, so far words hide behind near petals and the flowers look solid. |
| `src/render/atmosphere.ts`, `whispers.ts` | Stars, sparkles, falling petals, the heartbeat halo, and floating love messages that can be tapped. |
| `src/quality.ts` | Picks a device tier (pixel ratio, bloom, particle counts). The render loop lowers quality further if the frame rate drops. |

**Fonts:** `scripts/fetch-fonts.mjs` downloads Noto font files cut down to only the characters the bouquet uses, plus Cormorant Garamond for the titles. That is about 160 KB in total, all hosted with the site, so every script renders the same on any phone.

## Develop

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build into dist/
npm run preview    # serve the production build
```

If you change `translations.json`, run `npm run fetch-fonts` to regenerate the font files.

Add `?quality=low|medium|high` to the URL to force a performance tier.

## Deploy

On every push to `main`, `.github/workflows/deploy.yml` builds the site and publishes `dist/` to **GitHub Pages**. Vite uses a relative `base`, so it works from any repository sub-path. There is no backend: the site is fully static.

Built with [Three.js](https://threejs.org), [Vite](https://vitejs.dev) and TypeScript.

## License

MIT
