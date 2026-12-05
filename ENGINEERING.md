# ENGINEERING.md

Result of running this engine through five stretch-goal prompts (100x speed, delete half the code, find all edge cases,
re-evaluate the approach with unlimited time, polish). These are stretch goals, not hard targets; **no feature was cut to hit a number**.
Every conclusion is labelled **[measured]**, **[inferred]** or **[guess]**.

Machine: 8-core Linux x64, CPU only (SwiftShader), Chromium via Playwright, ffmpeg 7.1. Sample: `examples/demo-episode`, 882 frames at 1080x1920.
Reproduce: `bash scripts/bench.sh` (raw table in `docs/bench_results.tsv`), `node scripts/profile.mjs`.

## 1. "100x performance" - capture, full repaint, ffmpeg

Method: same 120-frame sample (frames 200-319), external wall-clock including Node + Chromium start-up, baseline vs. after, and a SHA-256
over the *decoded RGBA* of all frames to prove identical pixels (all five rows give `4b1eac6622b6`).

| Configuration | wall s | frames/s | vs baseline |
|---|---|---|---|
| baseline: 1 worker, shared browser, Playwright PNG, full repaint | 22.2 | 5.40 | 1.0x |
| 8 workers in **one** browser | 12.3 | 9.80 | 1.8x |
| 8 workers, **one Chromium process per worker** | 6.4 | 18.62 | 3.4x |
| + lossless PNG via CDP `optimizeForSpeed` (**shipped default**) | 5.6 | 21.57 | **4.0x** |
| + skip the forced repaint (**not shipped**, removes the determinism guard) | 5.0 | 23.85 | 4.4x |

Full episode (882 frames) **[measured]**: 67.4 s with 6 workers in a shared browser (first run) -> **29.2 s** with the shipped default (2.3x).
Single-worker full-episode baseline was not run; extrapolated from the sample **[inferred]**: ~163 s, so ~5.6x end to end.

Where the time goes, one worker, ms per frame **[measured]** (`scripts/profile.mjs`):
`renderAtFrame` 2.3 | forced repaint (hide + show, 2 rAF each) 63.6 | PNG screenshot 108.2 (JPEG q100: 60.3, lossy, not used).

Per module:

| Module | Before -> after | Status |
|---|---|---|
| Frame capture parallelism | 1.8x -> 3.4x by isolating browsers: a shared browser serialises rasterisation **[measured]**; cause is **[inferred]** (shared GPU/raster process) | shipped |
| PNG encode | 22.2 s -> 17.3 s single worker (1.28x), same decoded pixels **[measured]**; frames are 1.6x larger on disk (23 -> 38 MB per 120) | shipped |
| Forced full repaint | 64 ms/frame, ~30% of a frame; removing it gains ~10% **[measured]** but the guard exists because partial repaints change anti-aliased pixels **[inferred from the original bug history]** | kept |
| ffmpeg mux | 7.8 s (medium) -> 5.8 s (`--preset veryfast`, +15% size) -> 4.5 s (ultrafast, +300% size) **[measured]**; only ~10-20% of the pipeline | option, default unchanged |
| Browser QA (`qa_browser.mjs`) | 90.7 s -> 87.6 s (1.03x) **[measured]**: serial by design (one page, ~370 captures) | stuck |
| `renderAtFrame` itself | 2.3 ms | nothing to gain |

**Verdict: 100x is not reachable [measured/inferred]**: it needs ~540 frames/s; the floor on this machine is PNG encode + repaint at
~170 ms per frame per worker, and 8 cores give 4-5.6x. Frame de-duplication does not help either: 0 of 881 consecutive frame pairs
are identical **[measured]** (the beat-pulse field moves every frame).

## 2. "Delete half the code, keep every feature"

**[measured]** `kit/`: 3,544 code lines JS + 1,074 CSS, 865 comment lines (~19% of JS); `scripts/`: ~470 lines.
Done: the three components that each carried a private copy of `sinePulse` / `lighten` / `hexToRgb` now import `kit/engine/pulse.js`
(identical function bodies verified before merging); all 882 frames stayed pixel-identical **[measured]**.
That removed ~40 duplicated lines (net -19 lines after adding the 21-line shared file and the bug fix below), about 1% of the kit. Half is not reachable without removing features **[inferred]**: the 18 components are
separate visual features, each with its own DOM/SVG builder; the remaining comments hold the determinism rationale and are the
only record of why odd constructs exist. Candidate that was *not* done: collapsing per-component `validate()` into a schema
(**[guess]** ~5-8%, needs a design pass and a regression run).

## 3. Edge cases and logic holes

Found and fixed:
- **State leak in `CalendarStrip.update()` [measured]**: the highlight colour was only written once every cell was revealed, so frame 240 rendered
  after another frame differed from a cold render (replay modes `reverse`, `sameFrameTwice`, `jump` failed, `forward`/`coldStart` passed). It now resets to the stylesheet colour. QA then passed 5/5; forward-order output is unchanged (882/882 frames identical).
- **Loudness gate failed [measured]** (-15.74 LUFS): the synthetic mix was too peaky for a -1.5 dBTP linear loudnorm. Fixed by soft-clipping the synth bus and targeting -2.0 dBTP; now -14.1 LUFS, -1.15 dBTP.
- **Clean-checkout crash [measured]**: `make_audio.py` and `mux.py` did not create the output directory. Fixed.
- **Wasted work [measured]**: `--workers 8` for 2 frames started 8 browsers; now capped at the frame count. `--frames 5-2` and out-of-range ranges are rejected.
- **Windows path [inferred]**: `new URL(..).pathname` breaks on Windows paths; replaced with `fileURLToPath` (not run on Windows).

Known and not fixed:
- Replay determinism is checked on 72 of 882 frames (every 15th, scene ends, cues, 509-511). A state leak on an unsampled frame can slip through **[inferred]**. A `--dense` mode would cost ~15 min **[guess]**.
- Pixels are reproducible per machine and Chromium build, not across builds **[inferred]**.
- `bg_shake` only watches the side margins (x < 60 and x >= 920); jitter inside the content area is not covered **[measured by design]**.
- `mux.py` needs contiguous frames from `f0000`; a partial `--frames` render cannot be muxed.
- Unknown SFX cue names fall back to a generic tick in `make_audio.py`; the kit's `sfx.js` has a fixed vocabulary.

## 4. Re-evaluating the approach with unlimited time

- **Native 2D renderer without a browser** (Skia/canvas, our earlier internal canvas engine took this route): removes repaint + screenshot cost; likely 3-10x **[guess]**, but loses DOM/CSS layout, text shaping parity and the existing 18 components. Only worth it for a new kit.
- **DevTools `HeadlessExperimental.beginFrame` with virtual time**: deterministic compositing without the hide/show repaint trick, would cut ~30% of per-frame time **[guess]**; availability depends on the Chromium build.
- **Pipe raw frames to ffmpeg instead of PNG files**: avoids ~280 MB of disk writes per episode; gain **[guess]** 10-20% because PNG encode is the cost, not the disk.
- **GPU rasterisation**: faster but breaks cross-run pixel identity **[guess]**; contradicts the determinism goal.
- **Keep**: pure `(frame, props)` components, QA with 5 replay modes, and the per-frame full repaint - they are what made the output verifiable.

## 5. Top-engineer polish

Done: scripts share one `lib.mjs`; explicit exit codes and a single `qa.py` gate; arguments validated; defaults are safe (`repaint=full`,
isolated browsers); fonts bundled under OFL so output does not depend on installed fonts; the demo runs from a clean checkout with `bash scripts/demo.sh`;
docs state what is measured vs. assumed. Not done: automated unit tests for the scripts themselves (the QA gate is the test suite for the output), CI, Windows run, a `--dense` QA mode.
