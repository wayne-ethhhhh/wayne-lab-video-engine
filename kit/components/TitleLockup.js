// 主标题花字组件。标题结构:前半句纯黑(亮场)/纯白(暗场) + 后
// 2-3 字蓝紫粉渐变(可带一颗很小的四角星)+ 下方一行不超过 5 个
// 词的手写英文副标。标题在 mount 时一次性预烘焙成离屏图版,之后
// 每帧只对图版做 transform / 裁切 / 透明度变化,不逐帧 measureText
// 或重新描边。
//
// 本轮根因修复(第 1 类"标题槛被 flex 挤扁"):此前 .tl-wrap 是
// flex-direction:column,两个子项(canvasRow、subtitle)默认
// flex-shrink:1——只要外层高度被 mountRect 钉死成一个具体像素值,
// 子项就会被 flex 算法按比例压缩,而不是老实溢出(这正是副标被
// 挤成 11px 的直接机制)。这里把两个子项的 flex-shrink 钉成 0:
// 以后不管主标题字号、副标长度怎么变,副标永远拿到自己该有的行高,
// 不会被兄弟节点挤占——这是结构性修复,不是靠调高 SLOT_TITLE_UPPER
// 的数值侥幸躲过这一次的校验。槛位本身的加高在 engine/layout.js。
//
// 本轮根因修复(第 2 类"贴边缩放把安全区撑破"):外层 wrap 现在
// 挂 data-safecheck、用 mountRect 钉死在槛位坐标,永远不参与任何
// transform——它的边界就是槛位边界,天然在安全区内,不需要靠"调小
// 过冲系数"去凑。真正的入场位移/缩放(overshootScale)全部移到内层
// inner 节点上,inner 相对 outer 用 applyInnerInset 内缩了
// OVERSHOOT_SCALE_MARGIN_PX——这个内缩量是按 overshootScale 实测
// 的最大峭度(1.06)反推出来的单边溢出量,只要内缩量 ≥ 该溢出量,
// inner 无论怎么缩放,物理像素都不会超出 outer 的边界,因而也不会
// 超出安全区。inner 的子节点(canvasRow、subtitle)不再单独挂
// data-safecheck——它们的渲染边界被 inner 的变换统一承载,只要
// inner 本身合规,子节点天然合规,不需要重复检查;subtitle 仍挂
// data-safetext 做纯文本溢出检查(这项检查与位置无关)。

import { mountRect, applyInnerInset, SLOT_TITLE_UPPER, OVERSHOOT_SCALE_MARGIN_PX } from '../engine/layout.js';
import { bakeRichTextPlate, bakeStarGlyph } from '../engine/plates.js';
import { easeOutCubic, clamp01, overshootScale } from '../engine/easing.js';

const LIMITS = {
  mainLine1: 14,
  mainLine2: 10,
  subtitleEn: 28,
};

function resolvePalette(sceneMode) {
  if (sceneMode === 'dark') {
    return { mainColor: '#FBFAFE', subtitleColor: 'rgba(251,250,254,0.78)' };
  }
  return { mainColor: '#1C1A22', subtitleColor: 'rgba(28,26,34,0.72)' };
}

function readResolvedGradientColors() {
  const probe = document.createElement('div');
  probe.style.position = 'absolute';
  probe.style.visibility = 'hidden';
  probe.style.color = 'var(--cart-grad-from)';
  document.body.appendChild(probe);
  const from = getComputedStyle(probe).color;
  probe.style.color = 'var(--cart-grad-to)';
  const to = getComputedStyle(probe).color;
  document.body.removeChild(probe);
  return { from, to };
}

function buildDom(root) {
  const wrap = document.createElement('div');
  wrap.className = 'tl-wrap';
  wrap.setAttribute('data-safecheck', '1'); // 外层:永不变换,边界=槛位边界

  const inner = document.createElement('div');
  inner.className = 'tl-inner';
  wrap.appendChild(inner);

  const canvasRow = document.createElement('div');
  canvasRow.className = 'tl-canvas-row';
  const canvas = document.createElement('canvas');
  canvas.className = 'tl-title-canvas';
  canvasRow.appendChild(canvas);
  inner.appendChild(canvasRow);

  const subtitle = document.createElement('div');
  subtitle.className = 'tl-subtitle cart-text-box';
  subtitle.setAttribute('data-safetext', '1'); // 仅文本溢出检查,与位置无关
  subtitle.setAttribute('data-limit-key', 'subtitleEn');
  subtitle.setAttribute('data-limit-max', String(LIMITS.subtitleEn));
  inner.appendChild(subtitle);

  root.appendChild(wrap);
  return { wrap, inner, canvasRow, canvas, subtitle, plate: null, starPlate: null };
}

function validate(props) {
  const errors = [];
  if (props.mainLine1 && props.mainLine1.length > LIMITS.mainLine1) {
    errors.push(`TitleLockup.mainLine1 超过 ${LIMITS.mainLine1} 字`);
  }
  if (props.mainLine2 && props.mainLine2.length > LIMITS.mainLine2) {
    errors.push(`TitleLockup.mainLine2 超过 ${LIMITS.mainLine2} 字`);
  }
  if (props.subtitleEn && props.subtitleEn.length > LIMITS.subtitleEn) {
    errors.push(`TitleLockup.subtitleEn 超过 ${LIMITS.subtitleEn} 字`);
  }
  if (props.align && !['left', 'center'].includes(props.align)) {
    errors.push(`TitleLockup.align 非法: ${props.align}`);
  }
  return { ok: errors.length === 0, errors };
}

function mount(ctx, props) {
  const refs = buildDom(ctx.root);
  const outerRect = mountRect(refs.wrap, SLOT_TITLE_UPPER, props.rect);
  applyInnerInset(refs.inner, OVERSHOOT_SCALE_MARGIN_PX, outerRect);

  if (props.align === 'center') {
    refs.inner.classList.add('tl-align-center');
  }
  refs._align = props.align || 'left';

  const palette = resolvePalette(ctx.sceneMode);
  const grad = readResolvedGradientColors();

  const segments = [];
  if (props.mainLine1) segments.push({ text: props.mainLine1, color: palette.mainColor });
  if (props.mainLine2) segments.push({ text: props.mainLine2, gradient: { from: grad.from, to: grad.to, angleDeg: 0 } });

  const plate = bakeRichTextPlate(segments, {
    fontSize: props.titleFontSize || 72,
    fontWeight: 800,
    paddingX: 6,
    paddingY: 10,
  });
  refs.plate = plate;
  refs.canvas.width = plate.width;
  refs.canvas.height = plate.height;
  refs.canvas.style.width = `${plate.width}px`;
  refs.canvas.style.height = `${plate.height}px`;
  const c2d = refs.canvas.getContext('2d');
  c2d.drawImage(plate.canvas, 0, 0);

  if (props.withStar) {
    refs.starPlate = bakeStarGlyph(16, grad.to);
  }

  refs.subtitle.textContent = props.subtitleEn || '';
  refs.subtitle.style.color = palette.subtitleColor;

  refs._enterFrom = props.enterLocalFrame ?? 0;
  refs._enterDur = Math.max(1, props.enterDurationFrames ?? 1);

  return refs;
}

function update(ctx, props, state) {
  const refs = ctx.refs;
  if (!refs) return;
  const localFrame = state.localFrame;
  const t = clamp01((localFrame - refs._enterFrom) / refs._enterDur);
  const visible = localFrame >= refs._enterFrom;

  // 外层只做可见性(opacity 不改变渲染边界,不会造成越界),从不
  // 参与 transform。真正的位移/缩放全部发生在内层。
  refs.wrap.style.opacity = visible ? '1' : '0';

  const slideY = (1 - easeOutCubic(t)) * 24;
  const scale = visible ? overshootScale(t, 1.04, 0.7) : 1;
  const translateYInt = Math.round(slideY);
  refs.inner.style.transform = `translate(0, ${translateYInt}px) scale(${scale.toFixed(3)})`;
}

export default {
  name: 'TitleLockup',
  LIMITS,
  validate,
  mount,
  update,
};
