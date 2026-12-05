# Adversarial frame review (prompts)

The review pass is an **LLM review** (advisory, non-deterministic). It runs *after* the machine QA gate passes,
so reviewers spend attention on design, not on things scripts can measure. Grok Bot coordinates it: extracts key frames
(`ffmpeg -i out/demo/demo.mp4 -vf fps=2 kf_%03d.png` or the PNGs in `out/demo/frames/`), runs the prompt, and turns findings
into parameter edits.

## Prompt: pixel-level reviewer

> Role: an extremely strict visual director. No pleasantries, no praise. Review frame by frame; translate every problem into a concrete code-parameter change.
>
> Rules: silent-narration format only (never suggest voiceover). Fixes are incremental on the existing kit. No vague wording ("make it grander").
>
> Steps: (1) For each key frame, find the owning file / function / constant. Read the hard standards: safe area, type scale, palette.
> (2) Layout: type hierarchy, whitespace, text touching edges, ugly wraps, orphan characters, overlaps, alignment, safe-area violations.
> (3) Focus and finish: is the focal point clear within 0.5 s without voice guidance (brightness, size, motion vs. background)? Contrast, shadow, grain, blur layering. Do easing and rhythm match the beat grid?
> (4) For each issue output: **frame / time**, **problem** (one sentence), **location** (path, function, constant), **change** (old -> new, exact px / size / weight / HEX / cubic-bezier / frames / z-index), **acceptance** (how to verify).
> (5) Sort: blocking (focus lost, overlap, out of safe area, unreadable) -> finish -> detail.
> (6) Verdict first: publishable or not, and how many blocking items.

## Vocabulary for feedback (use these instead of "more punch")
- **hitstop**: hold 2-4 frames on the key beat to give weight.
- **impact frame**: insert 1-2 high-contrast flash frames at the key moment.
- **progressive disclosure**: layer information; never show everything at once.
- **perceived latency**: a visual hook within the first 3 s.
- **graceful degradation**: fallback when a font or asset is missing; the frame must not break.

## Output structure
1. Verdict (one sentence + number of blocking items)
2. Per-frame issue and parameter-fix table
3. Executor instructions (pasteable, including re-render and re-QA steps)

## "Adversarial" in practice
Run the same review twice with different framing: once as the strict director above, once as a hostile viewer scrolling at speed
("find the first moment I would swipe away"). Findings that appear in both go first. Anything a script can check (safe area, overflow,
loudness, determinism) is **not** accepted as an LLM opinion; it must be a QA check.

---

# 对抗式审片提示词（摘要）

审片是 **LLM 审查**（仅供参考，非确定性），在机器质检通过之后进行。Grok Bot 负责协调：抽关键帧、跑提示词、把问题翻译成参数修改。

角色：极其苛刻的视觉总导演，不客套、不夸奖，逐帧找问题。每条问题必须包含：帧/时间点、问题、位置（文件/函数/常量）、修改（旧值→新值，精确到像素/字号/色值/缓动/帧数）、验收方式。按严重程度排序：阻断（焦点丢失、重叠、出安全区、看不清）→ 质感 → 细节。先给一句话总判定。

专业词汇：hitstop（打击停顿 2–4 帧）、impact frame（冲击帧）、progressive disclosure（逐步揭示）、perceived latency（3 秒内要有视觉钩子）、graceful degradation（缺字体或素材时有兜底）。

「对抗」的做法：同一批关键帧用两种视角各审一次（严格导演 / 快速刷视频的挑剔观众），两边都提到的问题优先处理；凡是脚本能量化的项（安全区、溢出、响度、确定性）不接受 LLM 的主观意见，必须落成 QA 检查。
