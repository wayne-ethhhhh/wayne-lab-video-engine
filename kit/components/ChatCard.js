// 通用对话圆角卡(不是某个聊天 App 的皮肤)。thread 3-6 条消息,
// 按拍点逐条出现;头像用字母色点或扁平人物。
//
// 本轮根因修复(第 2 类同一结构问题在本文件里的实例):旧版直接给
// 挂 data-safecheck 的 panel 做 translate+scale——scale 的峭度是
// 1.03,槛位宽度 860 又正好贴着安全区左右边界(零余量),单边溢出量
// (0.03×860)/2≈12.9px,这是会真的让像素跑出安全区的,不是机制
// 误报。修法:外层 wrap 挂 data-safecheck、用 mountRect 钉死在槛位
// 坐标,永不参与 transform;真正的 translate+scale 移到内层 inner
// 节点,inner 相对 wrap 用 applyInnerInset 内缩 OVERSHOOT_SCALE_
// MARGIN_PX(28px,比实际需要的 12.9px 更宽松)。panel 本身只是纯
// 视觉容器(背景/圆角/阴影),铺满 inner 的 100% 空间,不再自己定位。
// 这会让面板可视宽度从 860 变窄为 804——这是消除真实越界风险必须
// 付出的外观代价,不是能回避的。
//
// 顺带把本文件内的 translate3d 改成二维 translate(z 分量本来就一直
// 是 0),因为本轮确实要重写这部分变换代码,按新规则写。

import { mountRect, applyInnerInset, SLOT_CONTENT_FULL, OVERSHOOT_SCALE_MARGIN_PX } from '../engine/layout.js';
import { createFlatCharacter } from './FlatCharacter.js';
import { easeOutCubic, clamp01, overshootScale } from '../engine/easing.js';

const LIMITS = {
  name: 4,
  text: 16,
};

function buildBubble(item, idx) {
  const row = document.createElement('div');
  row.className = `cc-row cc-row-${item.side === 'right' ? 'right' : 'left'}`;
  row.setAttribute('data-cc-idx', String(idx));

  const avatar = createFlatCharacter({ size: 56, outfitIndex: idx, label: (item.name || '').slice(0, 1) });
  avatar.classList.add('cc-avatar');

  const bubbleCol = document.createElement('div');
  bubbleCol.className = 'cc-bubble-col';

  const nameEl = document.createElement('div');
  nameEl.className = 'cc-name';
  nameEl.setAttribute('data-limit-key', 'name');
  nameEl.setAttribute('data-limit-max', String(LIMITS.name));
  nameEl.textContent = item.name || '';

  const bubble = document.createElement('div');
  bubble.className = 'cc-bubble cart-text-box';
  bubble.setAttribute('data-safetext', '1');
  bubble.setAttribute('data-limit-key', 'text');
  bubble.setAttribute('data-limit-max', String(LIMITS.text));
  bubble.textContent = item.text || '';

  bubbleCol.appendChild(nameEl);
  bubbleCol.appendChild(bubble);

  if (item.side === 'right') {
    row.appendChild(bubbleCol);
    row.appendChild(avatar);
  } else {
    row.appendChild(avatar);
    row.appendChild(bubbleCol);
  }

  return row;
}

function buildDom(root) {
  const wrap = document.createElement('div');
  wrap.className = 'cc-wrap';
  wrap.setAttribute('data-safecheck', '1'); // 外层:永不变换,边界=槛位边界

  const inner = document.createElement('div');
  inner.className = 'cc-inner';
  wrap.appendChild(inner);

  const panel = document.createElement('div');
  panel.className = 'cc-panel';
  inner.appendChild(panel);

  const list = document.createElement('div');
  list.className = 'cc-list';
  panel.appendChild(list);

  root.appendChild(wrap);
  return { wrap, inner, panel, list, rowEls: [] };
}

function validate(props) {
  const errors = [];
  const thread = props.thread || [];
  if (thread.length < 3 || thread.length > 6) {
    errors.push(`ChatCard.thread 条数必须在 3-6 之间,当前 ${thread.length}`);
  }
  thread.forEach((item, idx) => {
    if (item.name && item.name.length > LIMITS.name) {
      errors.push(`ChatCard.thread[${idx}].name 超过 ${LIMITS.name} 字`);
    }
    if (item.text && item.text.length > LIMITS.text) {
      errors.push(`ChatCard.thread[${idx}].text 超过 ${LIMITS.text} 字`);
    }
  });
  return { ok: errors.length === 0, errors };
}

function mount(ctx, props) {
  const refs = buildDom(ctx.root);
  const outerRect = mountRect(refs.wrap, SLOT_CONTENT_FULL, props.rect);
  applyInnerInset(refs.inner, OVERSHOOT_SCALE_MARGIN_PX, outerRect);

  const thread = props.thread || [];
  refs.rowEls = thread.map((item, idx) => {
    const row = buildBubble(item, idx);
    refs.list.appendChild(row);
    return row;
  });

  refs._panelEnterFrom = props.panelEnterLocalFrame ?? 0;
  refs._panelEnterDur = Math.max(1, props.panelEnterDurationFrames ?? 1);
  refs._beatStep = props.revealBeatStepFrames ?? 16;
  refs._firstRevealFrame = props.firstRevealLocalFrame ?? (refs._panelEnterFrom + refs._panelEnterDur);

  return refs;
}

function update(ctx, props, state) {
  const refs = ctx.refs;
  if (!refs) return;
  const localFrame = state.localFrame;

  // 外层只控制整体可见性(opacity 不改变 getBoundingClientRect,
  // 不会触发校验误判),从不参与 transform。
  const panelT = clamp01((localFrame - refs._panelEnterFrom) / refs._panelEnterDur);
  const panelVisible = localFrame >= refs._panelEnterFrom;
  refs.wrap.style.opacity = panelVisible ? '1' : '0';
  const slideY = Math.round((1 - easeOutCubic(panelT)) * 40);
  const scale = panelVisible ? overshootScale(panelT, 1.03, 0.75) : 1;
  refs.inner.style.transform = `translate(0, ${slideY}px) scale(${scale.toFixed(3)})`;

  refs.rowEls.forEach((row, idx) => {
    const revealFrame = refs._firstRevealFrame + idx * refs._beatStep;
    const rowT = clamp01((localFrame - revealFrame) / 10);
    const rowVisible = localFrame >= revealFrame;
    row.style.opacity = rowVisible ? '1' : '0';
    const rowSlide = Math.round((1 - easeOutCubic(rowT)) * 18);
    const dir = row.classList.contains('cc-row-right') ? 1 : -1;
    row.style.transform = rowVisible
      ? `translate(${dir * rowSlide}px, 0)`
      : `translate(${dir * 18}px, 0)`;
  });
}

export default {
  name: 'ChatCard',
  LIMITS,
  validate,
  mount,
  update,
};
