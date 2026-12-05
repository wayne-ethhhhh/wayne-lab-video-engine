// 系列主持助手(原创)。本轮未改造型,只修结构。
//
// 本轮根因修复(第 2 类同一结构问题):旧版直接给挂 data-safecheck
// 的 wrap 做垂直 translate(峰值 116px)。核对两个槛位(MASCOT_RECT_
// RIGHT/LEFT)的边界余量——底边 1226,位移后 1342,距安全区下界
// 1500 还远;左右边界分别贴着安全区左右界(60/920),但该方向只有
// 垂直位移,没有横向分量——从未真的越界,纯粹是结构性规则的违反,
// 这里只做结构调整、不内缩边距、不改变任何外观数值。translate3d
// 改成二维 translate,因为本轮确实要重写这部分变换代码。

import { mountRect, MASCOT_RECT_LEFT, MASCOT_RECT_RIGHT } from '../engine/layout.js';
import { easeOutCubic, clamp01 } from '../engine/easing.js';

function buildSvg() {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 120 120');
  svg.classList.add('hm-svg');

  const body = document.createElementNS(svgNS, 'ellipse');
  body.setAttribute('cx', '60');
  body.setAttribute('cy', '80');
  body.setAttribute('rx', '34');
  body.setAttribute('ry', '30');
  body.setAttribute('fill', 'var(--cart-mascot-coat)');
  svg.appendChild(body);

  const collar = document.createElementNS(svgNS, 'path');
  collar.setAttribute('d', 'M46 58 L60 76 L74 58');
  collar.setAttribute('fill', 'none');
  collar.setAttribute('stroke', 'var(--cart-mascot-outline)');
  collar.setAttribute('stroke-width', '3');
  collar.setAttribute('stroke-linecap', 'round');
  collar.setAttribute('stroke-linejoin', 'round');
  svg.appendChild(collar);

  const head = document.createElementNS(svgNS, 'circle');
  head.setAttribute('cx', '60');
  head.setAttribute('cy', '46');
  head.setAttribute('r', '32');
  head.setAttribute('fill', 'var(--cart-mascot-body)');
  head.setAttribute('stroke', 'var(--cart-mascot-outline)');
  head.setAttribute('stroke-width', '2');
  svg.appendChild(head);

  const glassesGroup = document.createElementNS(svgNS, 'g');
  glassesGroup.classList.add('hm-glasses');
  [[46, 46], [74, 46]].forEach(([cx, cy]) => {
    const ring = document.createElementNS(svgNS, 'circle');
    ring.setAttribute('cx', String(cx));
    ring.setAttribute('cy', String(cy));
    ring.setAttribute('r', '11');
    ring.setAttribute('fill', 'none');
    ring.setAttribute('stroke', 'var(--cart-mascot-outline)');
    ring.setAttribute('stroke-width', '3');
    glassesGroup.appendChild(ring);
  });
  const bridge = document.createElementNS(svgNS, 'line');
  bridge.setAttribute('x1', '57');
  bridge.setAttribute('y1', '46');
  bridge.setAttribute('x2', '63');
  bridge.setAttribute('y2', '46');
  bridge.setAttribute('stroke', 'var(--cart-mascot-outline)');
  bridge.setAttribute('stroke-width', '3');
  glassesGroup.appendChild(bridge);
  svg.appendChild(glassesGroup);

  const eyesGroup = document.createElementNS(svgNS, 'g');
  eyesGroup.classList.add('hm-eyes');
  [46, 74].forEach((cx) => {
    const eye = document.createElementNS(svgNS, 'circle');
    eye.setAttribute('cx', String(cx));
    eye.setAttribute('cy', '46');
    eye.setAttribute('r', '3.4');
    eye.setAttribute('fill', 'var(--cart-mascot-outline)');
    eyesGroup.appendChild(eye);
  });
  svg.appendChild(eyesGroup);

  const blinkGroup = document.createElementNS(svgNS, 'g');
  blinkGroup.classList.add('hm-blink-lines');
  blinkGroup.style.opacity = '0';
  [46, 74].forEach((cx) => {
    const line = document.createElementNS(svgNS, 'line');
    line.setAttribute('x1', String(cx - 5));
    line.setAttribute('y1', '46');
    line.setAttribute('x2', String(cx + 5));
    line.setAttribute('y2', '46');
    line.setAttribute('stroke', 'var(--cart-mascot-outline)');
    line.setAttribute('stroke-width', '2.6');
    line.setAttribute('stroke-linecap', 'round');
    blinkGroup.appendChild(line);
  });
  svg.appendChild(blinkGroup);

  [[40, 56], [80, 56]].forEach(([cx, cy]) => {
    const blush = document.createElementNS(svgNS, 'circle');
    blush.setAttribute('cx', String(cx));
    blush.setAttribute('cy', String(cy));
    blush.setAttribute('r', '4');
    blush.setAttribute('fill', 'var(--cart-coral)');
    blush.setAttribute('opacity', '0.35');
    svg.appendChild(blush);
  });

  return { svg, blinkGroup };
}

function buildDom(root) {
  const wrap = document.createElement('div');
  wrap.className = 'hm-wrap';
  wrap.setAttribute('data-safecheck', '1'); // 外层:永不变换

  const inner = document.createElement('div');
  inner.className = 'hm-inner';
  wrap.appendChild(inner);

  const { svg, blinkGroup } = buildSvg();
  inner.appendChild(svg);

  root.appendChild(wrap);
  return { wrap, inner, svg, blinkGroup };
}

function validate(props) {
  const errors = [];
  if (props.corner && !['left', 'right'].includes(props.corner)) {
    errors.push(`HostMascot.corner 非法: ${props.corner}`);
  }
  if (props.state && !['idle', 'think', 'nod', 'blink'].includes(props.state)) {
    errors.push(`HostMascot.state 非法: ${props.state}`);
  }
  if (!Number.isFinite(props.peekAtLocalFrame)) {
    errors.push('HostMascot.peekAtLocalFrame 必须是数字');
  }
  return { ok: errors.length === 0, errors };
}

function mount(ctx, props) {
  const refs = buildDom(ctx.root);
  const corner = props.corner === 'left' ? 'left' : 'right';
  const defaultRect = corner === 'left' ? MASCOT_RECT_LEFT : MASCOT_RECT_RIGHT;
  mountRect(refs.wrap, defaultRect, props.rect);

  refs._peekAt = props.peekAtLocalFrame ?? 0;
  refs._peekDur = props.peekDurationFrames ?? 14;
  refs._state = props.state || 'idle';
  return refs;
}

function update(ctx, props, state) {
  const refs = ctx.refs;
  if (!refs) return;
  const localFrame = state.localFrame;

  const peekT = clamp01((localFrame - refs._peekAt) / Math.max(1, refs._peekDur));
  const visible = localFrame >= refs._peekAt;
  refs.wrap.style.opacity = visible ? '1' : '0';
  const riseY = Math.round((1 - easeOutCubic(peekT)) * 116);
  refs.inner.style.transform = `translate(0, ${riseY}px)`;

  const mascotState = props.state || refs._state;
  const sincePeek = localFrame - refs._peekAt;

  if (mascotState === 'nod') {
    const nodWindowStart = refs._peekDur + 6;
    const nodWindowEnd = nodWindowStart + 10;
    let angle = 0;
    if (sincePeek >= nodWindowStart && sincePeek <= nodWindowEnd) {
      const nt = (sincePeek - nodWindowStart) / (nodWindowEnd - nodWindowStart);
      angle = Math.sin(nt * Math.PI) * 10;
    }
    refs.svg.style.transform = `rotate(${angle.toFixed(2)}deg)`;
    refs.blinkGroup.style.opacity = '0';
  } else if (mascotState === 'blink') {
    const blinkWindowStart = refs._peekDur + 8;
    const blinkWindowEnd = blinkWindowStart + 4;
    const inBlink = sincePeek >= blinkWindowStart && sincePeek <= blinkWindowEnd;
    refs.blinkGroup.style.opacity = inBlink ? '1' : '0';
    refs.svg.style.transform = 'rotate(0deg)';
  } else if (mascotState === 'think') {
    const tiltWindowStart = refs._peekDur + 4;
    const tilt = sincePeek >= tiltWindowStart ? 6 : 0;
    refs.svg.style.transform = `rotate(${tilt}deg)`;
    refs.blinkGroup.style.opacity = '0';
  } else {
    refs.svg.style.transform = 'rotate(0deg)';
    refs.blinkGroup.style.opacity = '0';
  }
}

export default {
  name: 'HostMascot',
  validate,
  mount,
  update,
};
