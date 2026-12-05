// 底部字幕轨(Caption)。解决第 4 类根因"缺字幕轨"——模板此前
// 没有字幕组件,演示 JSON 也没有字幕字段。
//
// 刻意不是场景里 inset:0 叠放的内容组件,是由 engine/stage.js 当作
// 持久覆盖层挂载一次的对象(参见 stage.js 本轮改动的说明):字幕是
// 按全局帧号排期的(project.meta.captions),与场景边界是两条独立
// 的时间轴,不应该绑定进某个场景的局部帧号系统里。
//
// 中文主句走预烘焙图版(与标题/金句同一套纪律:烘焙一次,之后只做
// 整体的显示/隐藏切换,不逐帧 measureText);可选的英文副句是次要
// 的小号说明文字,保持与其余组件里"正文级文字"同样不烘焙的做法
// (ChatCard 气泡、FourGrid 说明行都是如此),不是遗漏。
//
// 位置:y 1320..1490(CAPTION_RECT),中文主句落在该区上段
// (约 y1380-1440 的视觉中心),整体停在安全区下界 1500 之上。

import { mountRect, CAPTION_RECT } from '../engine/layout.js';
import { bakeCaptionPlate } from '../engine/plates.js';

const LIMITS = {
  zhLine: 18,
  en: 28,
};

const LINE_GAP_PX = 6;
const CANVAS_HEIGHT = 110; // 容纳最多两行 36px 字号的中文主句

function normalizeZhLines(zh) {
  if (Array.isArray(zh)) return zh.filter(Boolean).slice(0, 2);
  if (zh) return [zh];
  return [];
}

function buildDom(root) {
  const wrap = document.createElement('div');
  wrap.className = 'cap-wrap';
  wrap.setAttribute('data-safecheck', '1');

  const canvas = document.createElement('canvas');
  canvas.className = 'cap-zh-canvas';
  wrap.appendChild(canvas);

  const enEl = document.createElement('div');
  enEl.className = 'cap-en cart-text-box';
  enEl.setAttribute('data-safetext', '1');
  enEl.setAttribute('data-limit-key', 'en');
  enEl.setAttribute('data-limit-max', String(LIMITS.en));
  wrap.appendChild(enEl);

  root.appendChild(wrap);
  return { wrap, canvas, enEl };
}

function validate(props) {
  const errors = [];
  const captions = props.captions || [];
  captions.forEach((c, idx) => {
    const lines = normalizeZhLines(c.zh);
    if (lines.length === 0) {
      errors.push(`Caption.captions[${idx}] 缺少 zh 文案`);
    }
    lines.forEach((line, lineIdx) => {
      if (line.length > LIMITS.zhLine) {
        errors.push(`Caption.captions[${idx}].zh[${lineIdx}] 超过 ${LIMITS.zhLine} 字`);
      }
    });
    if (c.en && c.en.length > LIMITS.en) {
      errors.push(`Caption.captions[${idx}].en 超过 ${LIMITS.en} 字`);
    }
    if (!Number.isFinite(c.fromFrame) || !Number.isFinite(c.toFrame) || c.toFrame <= c.fromFrame) {
      errors.push(`Caption.captions[${idx}] fromFrame/toFrame 非法`);
    }
  });
  return { ok: errors.length === 0, errors };
}

function mount(ctx, props) {
  const refs = buildDom(ctx.root);
  const rect = mountRect(refs.wrap, CAPTION_RECT, props.rect);

  refs.canvas.width = rect.width;
  refs.canvas.height = CANVAS_HEIGHT;
  refs.canvas.style.width = `${rect.width}px`;
  refs.canvas.style.height = `${CANVAS_HEIGHT}px`;
  refs._visCtx = refs.canvas.getContext('2d');
  refs._canvasWidth = rect.width;

  const captions = props.captions || [];
  refs._captions = captions.map((c) => {
    const lines = normalizeZhLines(c.zh);
    const linePlates = lines.map((line) =>
      bakeCaptionPlate(line, { fontSize: 36, fontWeight: 700 })
    );
    return {
      fromFrame: c.fromFrame,
      toFrame: c.toFrame,
      linePlates,
      en: c.en || '',
    };
  });

  return refs;
}

function findActiveCaption(captions, globalFrame) {
  return captions.find((c) => globalFrame >= c.fromFrame && globalFrame < c.toFrame) || null;
}

function drawCaption(vctx, canvasWidth, canvasHeight, active) {
  vctx.clearRect(0, 0, canvasWidth, canvasHeight);
  if (!active || active.linePlates.length === 0) return;

  const totalHeight = active.linePlates.reduce((sum, p) => sum + p.height, 0)
    + LINE_GAP_PX * (active.linePlates.length - 1);
  let y = Math.round((canvasHeight - totalHeight) / 2);

  active.linePlates.forEach((plate) => {
    const x = Math.round((canvasWidth - plate.width) / 2);
    vctx.drawImage(plate.canvas, x, y);
    y += plate.height + LINE_GAP_PX;
  });
}

function update(ctx, props, state) {
  const refs = ctx.refs;
  if (!refs) return;
  const gf = state.globalFrame;
  const active = findActiveCaption(refs._captions, gf);

  // 每帧无条件清空再画,不依赖上一帧残留,保证纯函数式推进的一致性。
  drawCaption(refs._visCtx, refs._canvasWidth, CANVAS_HEIGHT, active);

  if (active) {
    refs.wrap.style.opacity = '1';
    refs.enEl.textContent = active.en || '';
    refs.enEl.style.display = active.en ? 'block' : 'none';
  } else {
    refs.wrap.style.opacity = '0';
    refs.enEl.textContent = '';
    refs.enEl.style.display = 'none';
  }
}

export default {
  name: 'Caption',
  LIMITS,
  validate,
  mount,
  update,
};
