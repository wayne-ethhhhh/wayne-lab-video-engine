# Engineering spec sheet (storyboard -> executable spec)

Method used by Grok Bot to turn a **locked** storyboard of a no-voiceover vertical short (BGM + motion only)
into a spec an executor agent can implement with zero ambiguity. Fill every section; no placeholders.

## Iron rules
1. Silent-narration format only: no voiceover script, no narration advice. The story is carried by BGM and motion.
2. Incremental work on the existing kit: read `kit/`, `examples/` and `docs/` first, extend with the same file and naming habits. No scaffolding rewrites.
3. No silent downgrade to a cheaper design. Hard visual problems get thought through and specified, not skipped.
4. Precision: the sheet must be pasteable to an executor. Forbidden: "etc.", "TBD", "tweak as you like", "...".

## Steps
1. **Read input**: storyboard + existing episode JSON, beats data, kit components, QA rules. Record hard constraints:
   1080x1920, 30 fps, safe area x 60..920 / y 160..1500, duration, caption rules.
2. **Information-density check**: for every scene, can a viewer read it in 1.5-2.5 s without voiceover? Slow, vague or overloaded shots are rebuilt: write original shot, problem, rebuilt shot.
3. **Timing table**: per scene, enter / hold / exit in frames **and** milliseconds (30 fps: f912 = 30.400 s); align to the beat grid
   (112.5 BPM = 16 frames/beat; tolerance <= 1 frame). Per animation: property, from -> to, duration, delay, easing `cubic-bezier(x1,y1,x2,y2)`.
4. **Hero-shot prototype**: the 1-2 hardest shots as complete runnable code (no pseudo-code, concrete numbers).
5. **Change list**: every file to add or edit (full path), what changes; every new data field with name, type, range, example.
6. **Acceptance criteria**: tickable checks with commands, e.g. duration error, beat error, caption hold time, safe-area bounds,
   loudness, key-frame screenshots. In this repo: `node scripts/qa_browser.mjs && python3 scripts/qa.py`.
7. **Self-check before delivery**: search the sheet for placeholder words; confirm there is no voiceover content.

## Output structure
1. Global parameters and constraints
2. Storyboard check and rebuilds
3. Per-scene timing table (frames / ms, easing, beat hits)
4. Hero-shot code prototype
5. File structure and data-field changes
6. Acceptance criteria
7. Executor instructions (pasteable)

---

# 工程规格单（分镜 → 可执行规格）

适用于无口播竖屏短片（只有 BGM 与动效）。输入是**定稿**分镜，输出是执行智能体可零歧义落地的规格单。

**铁律**：1）不写口播和旁白；2）在现有 `kit/` 上增量开发，不推倒重写；3）不静默降级；4）禁止「等等」「TBD」「自行发挥」「…」等占位。

**步骤**：读输入并记录硬约束（1080×1920、30fps、安全区 x 60..920 / y 160..1500、字幕规则）→ 逐幕信息密度检查（1.5–2.5 秒内可读，否则重构）→ 时序表（帧号与毫秒，对齐 112.5 BPM 拍点，误差 ≤ 1 帧，缓动用 cubic-bezier）→ 1–2 个高光镜头的完整可运行代码 → 文件与字段改动清单 → 可打勾的验收项（附命令）→ 交付前自查占位词。

**输出结构**：全片参数 / 分镜校验与重构 / 逐幕时序表 / 高光镜头代码 / 文件与字段改动 / 验收标准 / 执行指令。
