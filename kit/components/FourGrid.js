// 2x2 卡片。先建齐四格,再按 fillAtLocalFrame[] 依次把内容填入对应
// 格子,已填格保持不动。
//
// 本轮根因修复(第 2 类同一结构问题):旧版直接给挂 data-safecheck
// 的 wrap 做垂直 translate(峰值 24px)。核对过 SLOT_FOURGRID 的边界
// 余量(底边 1160,位移后 1184,距安全区下界 1500 还远,且该方向
// 没有横向位移或缩放)——这个位移从未真的让像素越界,纯粹是"挂了
// data-safecheck 的节点不该被 transform"这条结构性规则的违反,不是
// 真实越界,所以这里只做结构调整、不内缩边距、不改变任何外观数值。
// 把 translate3d 改成二维 translate(z 分量一直是 0),因为本轮确实
// 要重写这部分变换代码。

import { mountRect, SLOT_FOURGRID } from '../engine/layout.js';
import { easeOutCubic, clamp01, overshootScale } from '../engine/easing.js';

const LIMITS = {
  title: 8,
  line: 12,
};

function buildCard(idx) {
  const card = document.createElement('div');
  card.className = 'fg-card';
  card.setAttribute('data-fg-idx', String(idx));

  const iconSlot = document.createElement('div');
  iconSlot.className = 'fg-icon-slot';
  card.appendChild(iconSlot);

  const title = document.createElement('div');
  title.className = 'fg-title';
  title.setAttribute('data-limit-key', 'title');
  title.setAttribute('data-limit-max', String(LIMITS.title));
  card.appendChild(title);

  const line = document.createElement('div');
  line.className = 'fg-line cart-text-box';
  line.setAttribute('data-safetext', '1');
  line.setAttribute('data-limit-key', 'line');
  line.setAttribute('data-limit-max', String(LIMITS.line));
  card.appendChild(line);

  const fillLayer = document.createElement('div');
  fillLayer.className = 'fg-fill-layer';
  card.appendChild(fillLayer);

  return { card, iconSlot, title, line, fillLayer };
}

function renderIcon(iconSlot, iconKey) {
  iconSlot.innerHTML = '';
  if (!iconKey) return;
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.classList.add('fg-icon-svg');

  if (iconKey === 'check') {
    const circle = document.createElementNS(svgNS, 'circle');
    circle.setAttribute('cx', '50');
    circle.setAttribute('cy', '50');
    circle.setAttribute('r', '40');
    circle.setAttribute('fill', 'var(--cart-check-bg)');
    svg.appendChild(circle);
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', 'M32 52 L45 65 L70 36');
    path.setAttribute('stroke', 'var(--cart-check-fg)');
    path.setAttribute('stroke-width', '8');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
  } else if (iconKey === 'pencil') {
    const rect = document.createElementNS(svgNS, 'rect');
    rect.setAttribute('x', '20');
    rect.setAttribute('y', '42');
    rect.setAttribute('width', '60');
    rect.setAttribute('height', '16');
    rect.setAttribute('rx', '8');
    rect.setAttribute('fill', 'var(--cart-blue)');
    rect.setAttribute('transform', 'rotate(-20 50 50)');
    svg.appendChild(rect);
  } else if (iconKey === 'clock') {
    const circle = document.createElementNS(svgNS, 'circle');
    circle.setAttribute('cx', '50');
    circle.setAttribute('cy', '50');
    circle.setAttribute('r', '38');
    circle.setAttribute('fill', 'none');
    circle.setAttribute('stroke', 'var(--cart-purple)');
    circle.setAttribute('stroke-width', '8');
    svg.appendChild(circle);
    const hand = document.createElementNS(svgNS, 'line');
    hand.setAttribute('x1', '50');
    hand.setAttribute('y1', '50');
    hand.setAttribute('x2', '50');
    hand.setAttribute('y2', '26');
    hand.setAttribute('stroke', 'var(--cart-purple)');
    hand.setAttribute('stroke-width', '8');
    hand.setAttribute('stroke-linecap', 'round');
    svg.appendChild(hand);
  } else if (iconKey === 'stack') {
    [0, 1, 2].forEach((i) => {
      const rect = document.createElementNS(svgNS, 'rect');
      rect.setAttribute('x', String(22 + i * 4));
      rect.setAttribute('y', String(60 - i * 14));
      rect.setAttribute('width', '56');
      rect.setAttribute('height', '14');
      rect.setAttribute('rx', '6');
      rect.setAttribute('fill', i === 2 ? 'var(--cart-mint)' : 'var(--cart-box-sky)');
      svg.appendChild(rect);
    });
  }

  iconSlot.appendChild(svg);
}

function buildDom(root) {
  const wrap = document.createElement('div');
  wrap.className = 'fg-wrap';
  wrap.setAttribute('data-safecheck', '1'); // 外层:永不变换

  const inner = document.createElement('div');
  inner.className = 'fg-inner';
  wrap.appendChild(inner);

  const grid = document.createElement('div');
  grid.className = 'fg-grid';
  inner.appendChild(grid);

  root.appendChild(wrap);

  const cardRefs = [0, 1, 2, 3].map((idx) => {
    const built = buildCard(idx);
    grid.appendChild(built.card);
    return built;
  });

  return { wrap, inner, grid, cardRefs, filledSet: new Set() };
}

function validate(props) {
  const errors = [];
  const items = props.items || [];
  if (items.length !== 4) {
    errors.push(`FourGrid.items 必须正好 4 个,当前 ${items.length}`);
  }
  items.forEach((item, idx) => {
    if (item.title && item.title.length > LIMITS.title) {
      errors.push(`FourGrid.items[${idx}].title 超过 ${LIMITS.title} 字`);
    }
    if (item.line && item.line.length > LIMITS.line) {
      errors.push(`FourGrid.items[${idx}].line 超过 ${LIMITS.line} 字`);
    }
  });
  const fillAt = props.fillAtLocalFrame || [];
  if (fillAt.length !== items.length) {
    errors.push('FourGrid.fillAtLocalFrame 长度必须与 items 一致');
  }
  return { ok: errors.length === 0, errors };
}

function mount(ctx, props) {
  const refs = buildDom(ctx.root);
  mountRect(refs.wrap, SLOT_FOURGRID, props.rect);

  refs._items = props.items || [];
  refs._fillAt = props.fillAtLocalFrame || [];
  refs._gridEnterFrom = props.enterLocalFrame ?? 0;
  refs._gridEnterDur = Math.max(1, props.enterDurationFrames ?? 1);
  return refs;
}

function fillCardContent(cardRef, item) {
  cardRef.title.textContent = item.title || '';
  cardRef.line.textContent = item.line || '';
  renderIcon(cardRef.iconSlot, item.icon);
}

function update(ctx, props, state) {
  const refs = ctx.refs;
  if (!refs) return;
  const localFrame = state.localFrame;

  const gridT = clamp01((localFrame - refs._gridEnterFrom) / refs._gridEnterDur);
  const gridVisible = localFrame >= refs._gridEnterFrom;
  refs.wrap.style.opacity = gridVisible ? '1' : '0';
  refs.inner.style.transform = `translate(0, ${Math.round((1 - easeOutCubic(gridT)) * 24)}px)`;

  const beatPulse = ctx.clock ? ctx.clock.getBeatPulse(state.globalFrame, 0.3) : 0;

  refs.cardRefs.forEach((cardRef, idx) => {
    const item = refs._items[idx];
    const fillFrame = refs._fillAt[idx] ?? refs._gridEnterFrom;
    const isFilled = localFrame >= fillFrame;

    if (isFilled && !refs.filledSet.has(idx)) {
      fillCardContent(cardRef, item || {});
      refs.filledSet.add(idx);
    } else if (!isFilled && refs.filledSet.has(idx)) {
      fillCardContent(cardRef, {});
      refs.filledSet.delete(idx);
    } else if (isFilled) {
      fillCardContent(cardRef, item || {});
    }

    const fillT = clamp01((localFrame - fillFrame) / 10);
    cardRef.card.classList.toggle('fg-card-filled', isFilled);
    const scale = isFilled ? overshootScale(fillT, 1.05, 0.72) : 1;
    cardRef.fillLayer.style.opacity = isFilled ? '1' : '0';
    cardRef.card.style.transform = `scale(${scale.toFixed(3)})`;

    if (isFilled) {
      const iconScale = 1 + 0.06 * beatPulse;
      cardRef.iconSlot.style.transform = `scale(${iconScale.toFixed(3)})`;
    } else {
      cardRef.iconSlot.style.transform = 'scale(1)';
    }
  });
}

export default {
  name: 'FourGrid',
  LIMITS,
  validate,
  mount,
  update,
};
