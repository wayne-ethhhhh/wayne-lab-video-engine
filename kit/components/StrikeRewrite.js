// 划线改写:旧文案/乱码价先出现,再被划掉,替换为正确文案/价格。
// 笔迹是 localFrame 的闭式函数,按 t=(localFrame-strikeAtLocalFrame)/
// strikeDurationFrames 直接算出端点坐标,不依赖 CSS 动画。
//
// 本轮根因修复(第 5 类"inline 划改改完还留着线"):此前
// strikeLine.opacity 只在 localFrame>=strikeAt 时置 1,从未在改写
// 完成后置回 0。standalone 模式"看起来没事"是因为划线 SVG 嵌在
// oldRow 内部,oldRow 整体在改写后被设成 opacity:0,划线作为子节点
// 被父级的透明度带着一起隐藏——这是借了父节点的开关,不是划线自己
// 有收尾逻辑。inline 模式把划线和文字做成平级兄弟节点,没有父级
// 可借,这个本来就存在的 bug 才露出来。
// 修法:两种模式的划线显示条件都改成同时满足"已经开始划"且"还没
// 有改写完成"(localFrame>=strikeAt && !isRewritten),不依赖任何
// 父节点的透明度捎带——避免同类"借用父级开关"的隐藏耦合在其他
// 地方复发。划线只存在于"旧字被划掉、新字尚未落定"这一段,改写
// 完成后必须同时关掉旧字和划线,只留清楚的新价格,这条规则现在在
// 两种模式里都是显式判断,不是隐式继承来的。
//
// 其余逻辑(mode:"inline" 贴合 PosterCard 价格槛位、mode:"standalone"
// 独立卡)与上一轮一致,未改动。

import { mountRect, POSTER_PRICE_BAR_SLOT, SLOT_LOWER_BAND } from '../engine/layout.js';
import { overshootScale, clamp01 } from '../engine/easing.js';

const LIMITS = {
  oldText: 10,
  newText: 10,
};

function buildStandaloneDom(root) {
  const wrap = document.createElement('div');
  wrap.className = 'sr-wrap sr-mode-standalone';
  wrap.setAttribute('data-safecheck', '1');

  const oldRow = document.createElement('div');
  oldRow.className = 'sr-old-row';

  const oldText = document.createElement('span');
  oldText.className = 'sr-old-text';
  oldText.setAttribute('data-limit-key', 'oldText');
  oldText.setAttribute('data-limit-max', String(LIMITS.oldText));
  oldRow.appendChild(oldText);

  const svgNS = 'http://www.w3.org/2000/svg';
  const strikeSvg = document.createElementNS(svgNS, 'svg');
  strikeSvg.classList.add('sr-strike-svg');
  strikeSvg.setAttribute('viewBox', '0 0 300 60');
  strikeSvg.setAttribute('preserveAspectRatio', 'none');
  const strikeLine = document.createElementNS(svgNS, 'line');
  strikeLine.setAttribute('x1', '6');
  strikeLine.setAttribute('y1', '30');
  strikeLine.setAttribute('x2', '6');
  strikeLine.setAttribute('y2', '30');
  strikeLine.setAttribute('stroke', 'var(--cart-red)');
  strikeLine.setAttribute('stroke-width', '7');
  strikeLine.setAttribute('stroke-linecap', 'round');
  strikeSvg.appendChild(strikeLine);
  oldRow.appendChild(strikeSvg);

  wrap.appendChild(oldRow);

  const newRow = document.createElement('div');
  newRow.className = 'sr-new-row';
  const newText = document.createElement('span');
  newText.className = 'sr-new-text';
  newText.setAttribute('data-limit-key', 'newText');
  newText.setAttribute('data-limit-max', String(LIMITS.newText));
  newRow.appendChild(newText);
  wrap.appendChild(newRow);

  root.appendChild(wrap);
  return { wrap, oldRow, oldText, strikeSvg, strikeLine, newRow, newText };
}

function buildInlineDom(root) {
  const wrap = document.createElement('div');
  wrap.className = 'sr-wrap sr-mode-inline';
  wrap.setAttribute('data-safecheck', '1');

  const stack = document.createElement('div');
  stack.className = 'sr-inline-stack';
  wrap.appendChild(stack);

  const oldText = document.createElement('span');
  oldText.className = 'sr-inline-old-text';
  oldText.setAttribute('data-limit-key', 'oldText');
  oldText.setAttribute('data-limit-max', String(LIMITS.oldText));
  stack.appendChild(oldText);

  const svgNS = 'http://www.w3.org/2000/svg';
  const strikeSvg = document.createElementNS(svgNS, 'svg');
  strikeSvg.classList.add('sr-inline-strike-svg');
  strikeSvg.setAttribute('viewBox', '0 0 300 56');
  strikeSvg.setAttribute('preserveAspectRatio', 'none');
  const strikeLine = document.createElementNS(svgNS, 'line');
  strikeLine.setAttribute('x1', '10');
  strikeLine.setAttribute('y1', '28');
  strikeLine.setAttribute('x2', '10');
  strikeLine.setAttribute('y2', '28');
  strikeLine.setAttribute('stroke', '#FFFFFF');
  strikeLine.setAttribute('stroke-width', '6');
  strikeLine.setAttribute('stroke-linecap', 'round');
  strikeSvg.appendChild(strikeLine);
  stack.appendChild(strikeSvg);

  const newText = document.createElement('span');
  newText.className = 'sr-inline-new-text';
  newText.setAttribute('data-limit-key', 'newText');
  newText.setAttribute('data-limit-max', String(LIMITS.newText));
  stack.appendChild(newText);

  root.appendChild(wrap);
  return { wrap, stack, oldText, strikeSvg, strikeLine, newText };
}

function validate(props) {
  const errors = [];
  if (props.oldText && props.oldText.length > LIMITS.oldText) {
    errors.push(`StrikeRewrite.oldText 超过 ${LIMITS.oldText} 字`);
  }
  if (props.newText && props.newText.length > LIMITS.newText) {
    errors.push(`StrikeRewrite.newText 超过 ${LIMITS.newText} 字`);
  }
  if (!Number.isFinite(props.strikeAtLocalFrame)) {
    errors.push('StrikeRewrite.strikeAtLocalFrame 必须是数字');
  }
  if (!Number.isFinite(props.rewriteAtLocalFrame)) {
    errors.push('StrikeRewrite.rewriteAtLocalFrame 必须是数字');
  }
  if (Number.isFinite(props.strikeAtLocalFrame) && Number.isFinite(props.rewriteAtLocalFrame)
      && props.rewriteAtLocalFrame <= props.strikeAtLocalFrame) {
    errors.push('StrikeRewrite.rewriteAtLocalFrame 必须晚于 strikeAtLocalFrame');
  }
  if (props.mode && !['standalone', 'inline'].includes(props.mode)) {
    errors.push(`StrikeRewrite.mode 非法: ${props.mode}`);
  }
  return { ok: errors.length === 0, errors };
}

function mount(ctx, props) {
  const mode = props.mode || 'standalone';

  if (mode === 'inline') {
    const refs = buildInlineDom(ctx.root);
    mountRect(refs.wrap, props.targetRect || POSTER_PRICE_BAR_SLOT, props.rect);
    refs._mode = 'inline';
    refs.oldText.textContent = props.oldText || '';
    refs.newText.textContent = props.newText || '';
    refs._enterFrom = props.enterLocalFrame ?? 0;
    refs._enterDur = Math.max(1, props.enterDurationFrames ?? 1);
    refs._strikeAt = props.strikeAtLocalFrame;
    refs._strikeDur = props.strikeDurationFrames ?? 10;
    refs._rewriteAt = props.rewriteAtLocalFrame;
    refs._rewriteDur = props.rewriteDurationFrames ?? 10;
    return refs;
  }

  const refs = buildStandaloneDom(ctx.root);
  mountRect(refs.wrap, SLOT_LOWER_BAND, props.rect);
  refs._mode = 'standalone';
  refs.oldText.textContent = props.oldText || '';
  refs.newText.textContent = props.newText || '';
  refs._enterFrom = props.enterLocalFrame ?? 0;
  refs._enterDur = Math.max(1, props.enterDurationFrames ?? 1);
  refs._strikeAt = props.strikeAtLocalFrame;
  refs._strikeDur = props.strikeDurationFrames ?? 10;
  refs._rewriteAt = props.rewriteAtLocalFrame;
  refs._rewriteDur = props.rewriteDurationFrames ?? 10;
  return refs;
}

function update(ctx, props, state) {
  const refs = ctx.refs;
  if (!refs) return;
  const localFrame = state.localFrame;

  const enterT = clamp01((localFrame - refs._enterFrom) / refs._enterDur);
  const enterVisible = localFrame >= refs._enterFrom;
  refs.wrap.style.opacity = enterVisible ? '1' : '0';

  const strikeT = clamp01((localFrame - refs._strikeAt) / Math.max(1, refs._strikeDur));
  const isRewritten = localFrame >= refs._rewriteAt;
  const rewriteT = clamp01((localFrame - refs._rewriteAt) / Math.max(1, refs._rewriteDur));

  // 划线只在"已经开始划"且"还没有改写完成"这一段显示,改写完成后
  // 两种模式都显式把它关掉,不依赖任何父节点的透明度捎带。
  const strikeLineVisible = localFrame >= refs._strikeAt && !isRewritten;

  if (refs._mode === 'inline') {
    const x2 = 10 + strikeT * 280;
    refs.strikeLine.setAttribute('x2', String(x2));
    refs.strikeLine.style.opacity = strikeLineVisible ? '1' : '0';

    refs.oldText.style.opacity = isRewritten ? '0' : '1';
    refs.newText.style.opacity = isRewritten ? '1' : '0';
    const scale = isRewritten ? overshootScale(rewriteT, 1.04, 0.72) : 0.94;
    refs.newText.style.transform = `scale(${scale.toFixed(3)})`;
    return;
  }

  // standalone 分支:同样显式控制划线,不再依赖 oldRow 的父级透明度
  // 把它"顺便"隐藏掉——这正是本轮要消除的隐藏耦合。
  const x2 = 6 + strikeT * 288;
  refs.strikeLine.setAttribute('x2', String(x2));
  refs.strikeLine.style.opacity = strikeLineVisible ? '1' : '0';

  refs.oldRow.style.opacity = isRewritten ? '0' : '1';
  refs.newRow.style.opacity = isRewritten ? '1' : '0';
  const scale = isRewritten ? overshootScale(rewriteT, 1.05, 0.72) : 0.92;
  refs.newRow.style.transform = `scale(${scale.toFixed(3)})`;
}

export default {
  name: 'StrikeRewrite',
  LIMITS,
  validate,
  mount,
  update,
};
