// 木条货架 + 匿名方盒阵列。用于表达占比分区、虚线空位。
//
// 本轮根因修复(第 2 类同一结构问题):旧版直接给挂 data-safecheck
// 的 wrap 做垂直 translate(峰值 30px)。核对 SLOT_CONTENT_BELOW_TITLE
// 的边界余量(本轮加高 SLOT_TITLE_UPPER 后下移至 top:500,底边
// 1040,位移后 1070,距安全区下界 1500 还远,且该方向没有横向位移
// 或缩放)——从未真的越界,纯粹是结构性规则的违反,这里只做结构
// 调整、不内缩边距、不改变任何外观数值。translate3d 改成二维
// translate,因为本轮确实要重写这部分变换代码。

import { mountRect, SLOT_CONTENT_BELOW_TITLE } from '../engine/layout.js';
import { easeOutCubic, clamp01, overshootScale } from '../engine/easing.js';

const LIMITS = {
  sectionLabel: 8,
};

const BOX_COLOR_VARS = [
  '--cart-box-coral',
  '--cart-box-mint',
  '--cart-box-sky',
  '--cart-box-sand',
  '--cart-box-lavender',
  '--cart-box-pink',
];

function buildCell(cellInfo, idx) {
  const cell = document.createElement('div');
  cell.className = 'sg-cell';
  cell.setAttribute('data-sg-idx', String(idx));

  if (cellInfo.empty) {
    cell.classList.add('sg-cell-empty');
  } else {
    const colorVar = BOX_COLOR_VARS[idx % BOX_COLOR_VARS.length];
    const box = document.createElement('div');
    box.className = 'sg-box';
    box.style.background = `var(${colorVar})`;

    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.classList.add('sg-box-face');

    const circle = document.createElementNS(svgNS, 'circle');
    circle.setAttribute('cx', '50');
    circle.setAttribute('cy', '38');
    circle.setAttribute('r', '18');
    circle.setAttribute('fill', 'none');
    circle.setAttribute('stroke', '#FFFFFF');
    circle.setAttribute('stroke-width', '6');
    svg.appendChild(circle);

    const bar = document.createElementNS(svgNS, 'rect');
    bar.setAttribute('x', '26');
    bar.setAttribute('y', '68');
    bar.setAttribute('width', '48');
    bar.setAttribute('height', '8');
    bar.setAttribute('rx', '4');
    bar.setAttribute('fill', '#FFFFFF');
    svg.appendChild(bar);

    box.appendChild(svg);
    cell.appendChild(box);
  }

  if (cellInfo.sectionLabel) {
    const label = document.createElement('div');
    label.className = 'sg-section-label';
    label.setAttribute('data-limit-key', 'sectionLabel');
    label.setAttribute('data-limit-max', String(LIMITS.sectionLabel));
    label.textContent = cellInfo.sectionLabel;
    cell.appendChild(label);
  }

  return cell;
}

function buildDom(root, rows, cols) {
  const wrap = document.createElement('div');
  wrap.className = 'sg-wrap';
  wrap.setAttribute('data-safecheck', '1'); // 外层:永不变换

  const inner = document.createElement('div');
  inner.className = 'sg-inner';
  wrap.appendChild(inner);

  const shelf = document.createElement('div');
  shelf.className = 'sg-shelf';
  inner.appendChild(shelf);

  const gridScroll = document.createElement('div');
  gridScroll.className = 'sg-grid-scroll';
  inner.appendChild(gridScroll);

  const grid = document.createElement('div');
  grid.className = 'sg-grid';
  grid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
  grid.style.gridTemplateRows = `repeat(${rows}, 1fr)`;
  gridScroll.appendChild(grid);

  root.appendChild(wrap);
  return { wrap, inner, shelf, gridScroll, grid, cellEls: [] };
}

function validate(props) {
  const errors = [];
  const { rows, cols, cells } = props;
  if (!Number.isInteger(rows) || rows < 1 || rows > 4) {
    errors.push('ShelfGrid.rows 必须是 1-4 的整数');
  }
  if (!Number.isInteger(cols) || cols < 1 || cols > 6) {
    errors.push('ShelfGrid.cols 必须是 1-6 的整数');
  }
  (cells || []).forEach((c, idx) => {
    if (c.sectionLabel && c.sectionLabel.length > LIMITS.sectionLabel) {
      errors.push(`ShelfGrid.cells[${idx}].sectionLabel 超过 ${LIMITS.sectionLabel} 字`);
    }
  });
  return { ok: errors.length === 0, errors };
}

function mount(ctx, props) {
  const rows = props.rows || 2;
  const cols = props.cols || 4;
  const refs = buildDom(ctx.root, rows, cols);
  mountRect(refs.wrap, SLOT_CONTENT_BELOW_TITLE, props.rect);

  const cells = props.cells || [];
  refs.cellEls = cells.map((cellInfo, idx) => {
    const cellEl = buildCell(cellInfo, idx);
    refs.grid.appendChild(cellEl);
    return cellEl;
  });

  refs._enterFrom = props.enterLocalFrame ?? 0;
  refs._enterDur = Math.max(1, props.enterDurationFrames ?? 1);
  refs._cellStep = props.cellRevealStepFrames ?? 6;
  refs._firstCellFrame = props.firstCellRevealLocalFrame ?? (refs._enterFrom + refs._enterDur);

  return refs;
}

function update(ctx, props, state) {
  const refs = ctx.refs;
  if (!refs) return;
  const localFrame = state.localFrame;

  const t = clamp01((localFrame - refs._enterFrom) / refs._enterDur);
  const visible = localFrame >= refs._enterFrom;
  refs.wrap.style.opacity = visible ? '1' : '0';
  refs.inner.style.transform = `translate(0, ${Math.round((1 - easeOutCubic(t)) * 30)}px)`;

  refs.cellEls.forEach((cellEl, idx) => {
    const revealFrame = refs._firstCellFrame + idx * refs._cellStep;
    const cellVisible = localFrame >= revealFrame;
    const cellT = clamp01((localFrame - revealFrame) / 8);
    cellEl.style.opacity = cellVisible ? '1' : '0';
    const scale = cellVisible ? overshootScale(cellT, 1.06, 0.7) : 0.92;
    cellEl.style.transform = `scale(${scale.toFixed(3)})`;
  });
}

export default {
  name: 'ShelfGrid',
  LIMITS,
  validate,
  mount,
  update,
};
