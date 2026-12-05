// 双指标同框,两组绑定各自物件。left/right 各自是一张价签,红签
// 白字或白签黑字。数字格式化全部走 engine/format.js 的 fmtNum,
// 组件自身不拼接 prefix,避免出现双「¥」。
//
// 本轮根因修复(对应第 1 类"没有槽位"):默认位置改由
// engine/layout.js 的 SLOT_PRICETAG_BAND 提供(配合同场景的
// NumberSlam 用 SLOT_NUMBERSLAM_BAND,两者上下分区),并支持
// props.rect 做场景级覆盖。
//
// 本轮根因修复(对应第 5 类"NumberSlam 砸的数已经被价签揭示过"):
// 这不是靠"谁给谁让位"的运行时协调逻辑解决的——真正的问题是数据
// 绑定错了:如果 PriceTagPair 的一侧本来就填的是"3 版"这个确切
// 数字,那不管 NumberSlam 之后再揭示什么,观众都已经看过答案了,
// 任何运行时让位动画都只是在掩盖"同一个事实被说了两遍"这件事。
// 真正的修法是让 demo JSON 里蓄力阶段传的 value 本身就是占位符
// (例如 "?"),而不是预先揭示的真实数值——这是 data/demo_cartoon.json
// 这次改动的一部分,组件侧新增的能力是:当 props 某一侧的
// value==='?'(或任意非数字占位符)时,直接按原样显示该占位串,
// 不尝试走 fmtNum 的千分位/小数格式化(避免 "?" 被当成 NaN 处理出
// 奇怪结果),保证"蓄力态该显示什么"完全由传入的占位符决定,不是
// 组件自己猜一个。

import { mountRect, SLOT_PRICETAG_BAND } from '../engine/layout.js';
import { fmtNum } from '../engine/format.js';
import { easeOutCubic, clamp01, overshootScale } from '../engine/easing.js';

const LIMITS = {
  label: 8,
  unit: 4,
};

function buildTag(side) {
  const tag = document.createElement('div');
  tag.className = `ptp-tag ptp-tag-${side}`;

  const label = document.createElement('div');
  label.className = 'ptp-label';
  label.setAttribute('data-limit-key', 'label');
  label.setAttribute('data-limit-max', String(LIMITS.label));
  tag.appendChild(label);

  const value = document.createElement('div');
  value.className = 'ptp-value';
  tag.appendChild(value);

  const unit = document.createElement('div');
  unit.className = 'ptp-unit';
  unit.setAttribute('data-limit-key', 'unit');
  unit.setAttribute('data-limit-max', String(LIMITS.unit));
  tag.appendChild(unit);

  return { tag, label, value, unit };
}

function applyTone(tagRefs, tone) {
  tagRefs.tag.classList.toggle('ptp-tone-red', tone === 'red');
  tagRefs.tag.classList.toggle('ptp-tone-plain', tone !== 'red');
}

function isPlaceholderValue(value) {
  if (typeof value !== 'number') return true;
  return !Number.isFinite(value);
}

function fillTagContent(tagRefs, data) {
  tagRefs.label.textContent = data.label || '';

  if (isPlaceholderValue(data.value)) {
    // 占位符原样显示,不走 fmtNum —— 避免把 "?" 当数字格式化出
    // "NaN" 之类的结果。占位符本身该是什么,完全由 props 决定,
    // 不是组件自己拍定的默认文案。
    tagRefs.value.textContent = String(data.value ?? '?');
  } else {
    // fmtNum 已经把 prefix 拼进结果,这里直接整体显示在 value 里,
    // 不再单独渲染一个 prefix 节点,从结构上杜绝"再拼一次前缀"。
    tagRefs.value.textContent = fmtNum({
      value: data.value,
      kind: data.kind || 'plain',
      prefix: data.prefix,
      unit: '', // unit 单独一行展示,这里置空避免 fmtNum 把 unit 也拼进 value
    });
  }
  tagRefs.unit.textContent = data.unit || '';
  applyTone(tagRefs, data.tone);
}

function buildDom(root) {
  const wrap = document.createElement('div');
  wrap.className = 'ptp-wrap';
  wrap.setAttribute('data-safecheck', '1');

  const left = buildTag('left');
  const right = buildTag('right');
  wrap.appendChild(left.tag);
  wrap.appendChild(right.tag);

  root.appendChild(wrap);
  return { wrap, left, right };
}

function validate(props) {
  const errors = [];
  ['left', 'right'].forEach((side) => {
    const data = props[side];
    if (!data) {
      errors.push(`PriceTagPair.${side} 缺失`);
      return;
    }
    if (data.label && data.label.length > LIMITS.label) {
      errors.push(`PriceTagPair.${side}.label 超过 ${LIMITS.label} 字`);
    }
    if (data.unit && data.unit.length > LIMITS.unit) {
      errors.push(`PriceTagPair.${side}.unit 超过 ${LIMITS.unit} 字`);
    }
    if (data.tone && !['red', 'plain'].includes(data.tone)) {
      errors.push(`PriceTagPair.${side}.tone 非法: ${data.tone}`);
    }
  });
  return { ok: errors.length === 0, errors };
}

function mount(ctx, props) {
  const refs = buildDom(ctx.root);
  mountRect(refs.wrap, SLOT_PRICETAG_BAND, props.rect);

  fillTagContent(refs.left, props.left || {});
  fillTagContent(refs.right, props.right || {});

  refs._enterFrom = props.enterLocalFrame ?? 0;
  refs._enterDur = Math.max(1, props.enterDurationFrames ?? 1);
  refs._rightDelay = props.rightDelayFrames ?? 8;

  return refs;
}

function update(ctx, props, state) {
  const refs = ctx.refs;
  if (!refs) return;
  const localFrame = state.localFrame;

  // 内容可能随拍点切换,每帧按 props 重新填充,保证 renderAtFrame
  // 的纯函数式推进在任意调用顺序下结果一致。
  fillTagContent(refs.left, props.left || {});
  fillTagContent(refs.right, props.right || {});

  const leftT = clamp01((localFrame - refs._enterFrom) / refs._enterDur);
  const leftVisible = localFrame >= refs._enterFrom;
  refs.left.tag.style.opacity = leftVisible ? '1' : '0';
  const leftScale = leftVisible ? overshootScale(leftT, 1.05, 0.72) : 0.9;
  refs.left.tag.style.transform = `translate3d(0, ${Math.round((1 - easeOutCubic(leftT)) * 26)}px, 0) scale(${leftScale.toFixed(3)})`;

  const rightFrom = refs._enterFrom + refs._rightDelay;
  const rightT = clamp01((localFrame - rightFrom) / refs._enterDur);
  const rightVisible = localFrame >= rightFrom;
  refs.right.tag.style.opacity = rightVisible ? '1' : '0';
  const rightScale = rightVisible ? overshootScale(rightT, 1.05, 0.72) : 0.9;
  refs.right.tag.style.transform = `translate3d(0, ${Math.round((1 - easeOutCubic(rightT)) * 26)}px, 0) scale(${rightScale.toFixed(3)})`;
}

export default {
  name: 'PriceTagPair',
  LIMITS,
  validate,
  mount,
  update,
};
