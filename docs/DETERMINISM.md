# Determinism rules

A frame is a pure function of `(frameIndex, props)`. Rendering frame N must give the same pixels whether it is rendered
first, last, twice in a row, after a jump, or on a cold page. `scripts/qa_browser.mjs` tests exactly that.

1. **No clocks or randomness** in components: no `Date.now()`, `performance.now()`, `Math.random()`, rAF-driven state, CSS transitions/animations/filters.
   Seeded RNG lives in `kit/engine/rng.js`.
2. **Shared light canvas** (`#l2-canvas`) is cleared unconditionally every frame (`ctx.reset()`), and has `will-change: transform` in
   `kit/design/base.css` so it is always its own compositor layer (otherwise anti-aliasing differs between frames).
3. **Forced full repaint before every capture** (`scripts/lib.mjs: capture`): hide `#stage-root`, wait for presented frames, restore, wait
   again. A partial repaint rounds anti-aliased edges differently than a cold full paint.
4. **PosterCard uses a 2D `translate()` + `scale()`**, never `translate3d`, to avoid promoting it to a GPU layer that rasterises differently.
5. **Fonts are loaded before any component mounts** (`kit/engine/stage.js: ensureFontsReady`) and bundled as OFL subsets (`kit/fonts/`).
   Otherwise the first use of a weight measures text with a fallback font.
6. **Chromium flags** (in `scripts/lib.mjs`): `--font-render-hinting=none --disable-lcd-text --force-device-scale-factor=1
   --disable-accelerated-2d-canvas --disable-gpu-rasterization --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`.
   Output is reproducible *per machine/Chromium build*; hashes in reports are not promised to match across different builds.
7. **`update()` must overwrite every style it ever writes**, on every call. A component that only writes a style under some
   condition leaks state between frames (this was a real bug, see `ENGINEERING.md`).
