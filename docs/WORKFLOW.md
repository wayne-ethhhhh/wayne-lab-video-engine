# Workflow: storyboard -> engineering spec -> render -> machine QA -> adversarial review

*中文版见下半部分 / Chinese below.*

```
storyboard (human + Grok Bot)         episode.json (data, the only per-episode input)
        |                                     |
        v                                     v
engineering spec sheet  ------------>  scripts/render.mjs   (deterministic frames)
 (docs/SPEC_TEMPLATE.md)                scripts/make_audio.py / your licensed BGM
                                        scripts/mux.py       (ffmpeg, -14 LUFS)
                                              |
                                              v
                              scripts/qa_browser.mjs + scripts/qa.py  (machine QA gate)
                                              |
                                              v
                              adversarial review (docs/REVIEW_PROMPTS.md)
                                              |
                                              v
                              fix list -> edit episode.json -> re-render -> re-QA
```

## Who does what (honest division of labour)

| Step | Done by |
|---|---|
| Turning a locked storyboard into an engineering spec sheet (frame-exact timing table, props, acceptance checks) | **Grok Bot** — it follows the method in `SPEC_TEMPLATE.md` |
| Orchestration: preparing briefs, launching renders/QA runs, collecting results, tracking fix rounds | **Grok Bot** |
| Review coordination: extracting key frames, running the review prompt, converting findings into parameter changes (file / constant / old -> new / acceptance) | **Grok Bot** (the review pass itself is an LLM review; the prompt is in `REVIEW_PROMPTS.md`) |
| Running QA and reporting results honestly (including failures) | **Grok Bot** runs it; the verdicts come from scripts |
| Writing `scripts/` (capture, mux, audio synth, QA) and `docs/` in this repository | **Grok Bot** (this release pass) |
| Component code in `kit/` (TitleLockup, ChatCard, PosterCard, ...) and the per-episode visual design | General-purpose LLM design sessions driven by Grok-Bot-written briefs; assembled, compiled and bug-fixed in agent runs. **Not hand-written by Grok Bot from scratch.** One of its bugs was found by our QA and fixed here (see `ENGINEERING.md`). |
| Pixel output, loudness, safe-area and determinism verdicts | **Deterministic scripts** — no model judgement involved |
| Final creative decisions and publishing | The human author (@Wayne_ethhhhh) |

What is **not** automated: BGM selection (a human picks licensed music), storyboard writing, the LLM review itself
(non-deterministic, advisory), and any publishing step.

---

# 工作流：分镜 → 工程规格单 → 渲染 → 机器质检 → 对抗式审片

流程图见上方。分工如实如下：

| 环节 | 谁做 |
|---|---|
| 把定稿分镜写成工程规格单（逐帧时序表、props、验收项） | **Grok Bot**，按 `SPEC_TEMPLATE.md` 的方法 |
| 编排：准备任务单、启动渲染和质检、回收结果、跟踪修订轮次 | **Grok Bot** |
| 审片协调：抽关键帧、跑审片提示词、把问题翻译成参数修改 | **Grok Bot**（审片本身是 LLM 审查，提示词见 `REVIEW_PROMPTS.md`） |
| 跑 QA 并如实汇报（包括失败） | Grok Bot 执行，结论由脚本给出 |
| 本仓库 `scripts/` 与 `docs/` 的编写 | **Grok Bot**（本次整理） |
| `kit/` 里的组件代码与单集视觉设计 | 通用大模型设计会话（任务单由 Grok Bot 撰写），再由智能体组装、编译、修错；**并非 Grok Bot 从零手写**。其中一处缺陷由本仓库 QA 发现并在此修复（见 `ENGINEERING.md`） |
| 像素输出、响度、安全区、确定性判定 | **确定性脚本**，不含模型判断 |
| 最终创意决定与发布 | 作者本人 @Wayne_ethhhhh |

不自动化的部分：BGM 选择（人工挑选有授权的音乐）、分镜写作、LLM 审片本身（非确定性，仅作参考）、任何发布动作。
