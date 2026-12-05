# WAYNE LAB Video Engine

**Built with Grok Bot.** A deterministic render engine and production workflow for 1080x1920 / 30 fps short vertical videos:
DOM/CSS components -> frame-exact capture -> ffmpeg mux (-14 LUFS) -> automated QA gate -> review loop.
Author: **WAYNE LAB** ([@Wayne_ethhhhh](https://x.com/Wayne_ethhhhh)). License: MIT.

| | | |
|---|---|---|
| ![frame 20](docs/frames/f0020_title.png) | ![frame 510](docs/frames/f0510_slam.png) | ![frame 700](docs/frames/f0700_judgment.png) |

*Real frames rendered by this repo (`examples/demo-episode`, text and numbers are **demo data**).
A 8 s clip around the slam beat: [`docs/sample_8s.mp4`](docs/sample_8s.mp4).*

## What is in the box

| Path | What |
|---|---|
| `kit/` | The render kit: stage engine (`engine/`), 18 components (`components/`), design tokens (`design/`), OFL font subsets (`fonts/`). Zero build step: plain ES modules + CSS served statically. |
| `examples/demo-episode/episode.json` | A runnable 882-frame (29.4 s) demo episode. All text is demo text; the badge "演示数据" ("demo data") is rendered automatically. |
| `scripts/render.mjs` | Deterministic capture: episode JSON -> `f0000.png ...` with parallel workers and forced full repaint. |
| `scripts/make_audio.py` | Synthesises a royalty-free placeholder soundtrack (112.5 BPM loop + SFX cues from the episode). Bring your own licensed music instead via `mux.py --audio`. |
| `scripts/mux.py` | ffmpeg: frames + audio -> mp4, two-pass loudnorm to -14 LUFS, AAC 192k. |
| `scripts/qa_browser.mjs`, `scripts/qa.py` | Machine QA gate: frames, assets, duration, loudness, safe area, caption schedule/overflow, determinism (5 replay modes), background shake, slam-beat peak. |
| `scripts/bench.sh`, `scripts/profile.mjs` | Reproducible capture benchmark used in `ENGINEERING.md`. |
| `docs/` | `WORKFLOW.md` (who does what), `SPEC_TEMPLATE.md` (storyboard -> spec sheet), `REVIEW_PROMPTS.md`, `DETERMINISM.md`. |
| `ENGINEERING.md` | Measured performance work, edge cases found, and honest limits. |

Fixed format: 1080x1920 @ 30 fps; safe area x 60..920, y 160..1500; BGM grid 112.5 BPM (16 frames/beat); slam cue on frame 510; target loudness -14 LUFS.

## Install and run

Requirements: Node >= 18, Python 3 with `numpy` and `Pillow`, `ffmpeg` (libx264, aac, loudnorm), and Google Chrome or Chromium
(set `CHROME_PATH=/path/to/chrome` if it is not the stable `chrome` channel). Tested on Linux x64 (CPU only, no GPU needed).

```bash
npm install                 # installs playwright-core (it drives your local Chrome; no browser download)
pip install numpy pillow
bash scripts/demo.sh        # synth audio -> render -> mux -> browser QA -> QA gate; outputs in out/demo/
```

Or step by step:

```bash
python3 scripts/make_audio.py --episode examples/demo-episode/episode.json --out out/demo/audio.wav
node scripts/render.mjs --project examples/demo-episode/episode.json --out out/demo --workers 4   # default: min(8, CPU cores)
python3 scripts/mux.py --frames out/demo/frames --audio out/demo/audio.wav --out out/demo/demo.mp4
node scripts/qa_browser.mjs --out out/demo && python3 scripts/qa.py --out out/demo
```

Preview in a browser: `python3 -m http.server 8000` then open `http://localhost:8000/kit/index.html?debug=1` (safe-area box, frame slider).

## Status (honest)

- **Runs end to end** on the demo episode here; results of the last run are in `docs/qa_report.json` / `docs/REPORT.md`.
- **Not reproducible bit-for-bit across machines**: pixel hashes depend on the Chromium build and fonts. Within one machine, 5 replay modes are verified identical.
- **Not included**: music (use your own licensed track), a storyboard generator, and the LLM review itself (prompts only: `docs/REVIEW_PROMPTS.md`).
- Kit source comments are mostly Chinese; docs and scripts are English-first.

## Built with Grok Bot - what Grok Bot did, and what scripts did

- **Grok Bot**: orchestration of the whole pipeline; writing the engineering spec sheets from storyboards; coordinating review rounds and turning findings into parameter fixes; running QA and reporting results; writing `scripts/` and `docs/` in this repository (rewritten and cleaned up from earlier internal capture/QA scripts); running the performance and edge-case pass in `ENGINEERING.md`.
- **Deterministic scripts** (no model involved): capture, mux, loudness, every QA verdict.
- **Other LLM sessions**: the component code in `kit/` and the per-episode visual designs were produced in general-purpose LLM design sessions from briefs written by Grok Bot, then assembled, compiled and debugged in agent runs. Grok Bot did not hand-write the kit from scratch. See `docs/WORKFLOW.md`.
- **Human**: storyboards, music choice, creative decisions, publishing.

## License

MIT (`LICENSE`). `kit/fonts/` are Noto Sans SC subsets under SIL OFL 1.1. The demo soundtrack is synthesised by `make_audio.py` (no third-party audio).

---

# WAYNE LAB 视频引擎（中文）

**Built with Grok Bot。** 一套确定性的竖屏短视频渲染引擎与生产流程：1080×1920 / 30fps，DOM/CSS 组件 → 逐帧精确截图 → ffmpeg 合成（−14 LUFS）→ 自动化质检门禁 → 审片修订循环。作者：**WAYNE LAB**（[@Wayne_ethhhhh](https://x.com/Wayne_ethhhhh)），许可证 MIT。

## 内容

- `kit/`：渲染包（舞台引擎、18 个组件、设计 token、OFL 字体子集），无需构建，纯 ES 模块 + CSS。
- `examples/demo-episode/`：可运行的 882 帧（29.4 秒）演示集，文案均为演示文案，画面自动带「演示数据」角标。
- `scripts/`：`render.mjs`（确定性逐帧截图）、`make_audio.py`（合成无版权占位配乐）、`mux.py`（合成，−14 LUFS）、`qa_browser.mjs` + `qa.py`（机器质检）、`bench.sh`（基准）。
- `docs/`：工作流分工、规格单模板、审片提示词、确定性规则。`ENGINEERING.md`：实测性能工作、边缘情况与限制。

## 安装与运行

需要 Node ≥ 18、Python 3（numpy、Pillow）、ffmpeg、Google Chrome / Chromium（可用 `CHROME_PATH` 指定）。

```bash
npm install
pip install numpy pillow
bash scripts/demo.sh      # 配乐 → 渲染 → 合成 → 浏览器质检 → 质检门禁，输出在 out/demo/
```

## 如实说明

- 演示集已在本机完整跑通，最近一次质检结果见 `docs/qa_report.json`。
- 跨机器不保证逐比特一致（取决于 Chromium 版本与字体）；同一台机器内 5 种重放模式已验证一致。
- 不包含：音乐（请自备有授权的曲目）、分镜生成器、LLM 审片本身（仅提供提示词）。

## Grok Bot 做了什么，脚本做了什么

- **Grok Bot**：整条流程的编排；把分镜写成工程规格单；协调审片并把问题翻译成参数修改；运行质检并如实汇报；编写本仓库 `scripts/` 与 `docs/`（由早期内部截图与质检脚本重写整理）；完成 `ENGINEERING.md` 中的性能与边缘情况排查。
- **确定性脚本**（无模型参与）：截图、合成、响度、全部质检判定。
- **其他 LLM 会话**：`kit/` 的组件代码与单集视觉设计来自通用大模型设计会话（任务单由 Grok Bot 撰写），再由智能体组装、编译、调试；并非 Grok Bot 从零手写。
- **人**：分镜、选曲、创意决定、发布。
