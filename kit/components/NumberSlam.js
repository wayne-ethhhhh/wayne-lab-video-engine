// 关键数字砸下。内容可配置:kind 为 "money"|"days"|"count",命中
// 前显示与"这条数据实际配的单位"一致的蓄力占位(props.unit 优先,
// 这部分逻辑上一轮已修,本轮未改),命中时刻由 hitAtLocalFrame 锚定。
//
// 本轮根因修复(第 2 类"贴边缩放把安全区撑破"):外层 wrap 现在
// 挂 data-safecheck、用 mountRect 钉死在槛位坐标,永远不参与任何
// transform。命中冲击缩放(峰值 1.18)全部移到内层 inner 节点上,
// inner 相对 outer 用 applyInnerInset 内缩了 IMPACT_SCALE_MARGIN_PX
// ——这个内缩量直接按实测的 f510 越界数字(左 −17.4/右 997.4)反推,
// 保证内层无论怎么冲击缩放,物理像素都不会超出外层边界。
//
// 本轮根因修复(第 4 类"第 510 帧是闪白,不是把数字砸清楚"):问题
// 不是"闪光强度/半径没调好",是共享 L2 画布在 DOM 结构上的层叠
// 顺序(#l2-canvas z-index 5,#scene-layer z-index 0,前者是后者的
// 平级兄弟)决定了场景内任何文字,不论自己 z-index 写多大,都无法
// 穿透祖先的层叠上下文去盖过 L2 画布——这是层叠规则决定的,不是
// 可调参数。本轮不再借助共享 L2 画布做"衬在数字下面"的效果:
// 冲击视觉改为在组件自己的 .ns-inner 内部(一个独立的局部层叠
// 上下文)用一个局部背景层实现,背景层 z-index 比数字文本更低,
// 在同一个局部上下文里真实生效——数字文本稳稳盖在背景之上,是
// 结构保证,不是猜一个够小的半径侥幸不盖住数字。整屏级的冲击力
// 改由"背景色瞬间跳变 + 整体冲击缩放"提供,这块背景本身占了
// SLOT_NUMBERSLAM_BAND 相当大的面积,裁到主舞台后仍能贡献足够的
// 平均像素差,不需要再借助覆盖全画布的白色闪光。
// 副带好处:不再需要 updateL2 里那段靠 getBoundingClientRect 实测
// value 文本位置来定位光核中心的逻辑——光核位置现在只是局部背景层
// 内一个固定比例的径向渐变,是 (frameIndex, props) 的纯函数,不再
// 依赖任何运行时 DOM 测量,进一步降低了"同一帧结果不一致"的风险
// 面,但这不是本轮要解决的主线问题,顺带写明。

import { mountRect, applyInnerInset, SLOT_NUMBERSLAM_BAND, IMPACT_SCALE_MARGIN_PX } from '../engine/layout.js';
import { fmtNum } from '../engine/format.js';
import { expoDecay, clamp01 } from '../engine/easing.js';

const LIMITS = {
  label: 8,
};

const KIND_DEFAULT_UNIT_FOR_PLACEHOLDER = {
  days: '天',
  count: '条',
};

function buildDom(root) {
  const wrap = document.createElement('div');
  wrap.className = 'ns-wrap';
  wrap.setAttribute('data-safecheck', '1'); // 外层:永不变换,边界=槛位边界

  const inner = document.createElement('div');
  inner.className = 'ns-inner';
  wrap.appendChild(inner);

  const dim = document.createElement('div');
  dim.className = 'ns-dim-overlay';
  inner.appendChild(dim);

  const impactBg = document.createElement('div');
  impactBg.className = 'ns-impact-bg';
  inner.appendChild(impactBg);

  const label = document.createElement('div');
  label.className = 'ns-label';
  label.setAttribute('data-limit-key', 'label');
  label.setAttribute('data-limit-max', String(LIMITS.label));
  inner.appendChild(label);

  const value = document.createElement('div');
  value.className = 'ns-value';
  inner.appendChild(value);

  root.appendChild(wrap);
  return { wrap, inner, dim, impactBg, label, value };
}

/**
 * 蓄力占位符:prefix(money 默认 ¥,否则默认空)+ "?" + unit。
 * unit 优先取 props.unit,没传才按 kind 兜底。
 */
function placeholderFor(props) {
  const prefix = props.prefix !== undefined
    ? props.prefix
    : (props.kind === 'money' ? '¥' : '');
  const unit = props.unit !== undefined
    ? props.unit
    : (KIND_DEFAULT_UNIT_FOR_PLACEHOLDER[props.kind] || '');
  return `${prefix}?${unit}`;
}

function validate(props) {
  const errors = [];
  if (!['money', 'days', 'count'].includes(props.kind)) {
    errors.push(`NumberSlam.kind 非法: ${props.kind}`);
  }
  if (props.label && props.label.length > LIMITS.label) {
    errors.push(`NumberSlam.label 超过 ${LIMITS.label} 字`);
  }
  if (!Number.isFinite(props.hitAtLocalFrame)) {
    errors.push('NumberSlam.hitAtLocalFrame 必须是数字');
  }
  return { ok: errors.length === 0, errors };
}

function mount(ctx, props) {
  const refs = buildDom(ctx.root);
  const outerRect = mountRect(refs.wrap, SLOT_NUMBERSLAM_BAND, props.rect);
  applyInnerInset(refs.inner, IMPACT_SCALE_MARGIN_PX, outerRect);

  refs.label.textContent = props.label || '';
  refs._hitFrame = props.hitAtLocalFrame;
  refs._settleFrames = props.settleFrames ?? 8;
  refs._chargeStartFrame = props.chargeStartLocalFrame ?? Math.max(0, props.hitAtLocalFrame - 24);
  return refs;
}

function renderValueText(valueEl, props, isHit) {
  if (!isHit) {
    valueEl.textContent = placeholderFor(props);
    return;
  }
  valueEl.textContent = fmtNum({
    value: props.value,
    kind: props.kind,
    prefix: props.prefix,
    unit: props.unit,
  });
}

function update(ctx, props, state) {
  const refs = ctx.refs;
  if (!refs) return;
  const localFrame = state.localFrame;
  const hitFrame = refs._hitFrame;
  const isHit = localFrame >= hitFrame;

  renderValueText(refs.value, props, isHit);

  // 外层只控制整体可见性(opacity,不参与 transform)。
  const beforeCharge = localFrame < refs._chargeStartFrame;
  refs.wrap.style.opacity = beforeCharge ? '0' : '1';
  if (beforeCharge) {
    refs.dim.style.opacity = '0';
    refs.impactBg.style.opacity = '0';
    refs.inner.style.transform = 'scale(0.86)';
    return;
  }

  if (!isHit) {
    // 蓄力态:单调压暗 + 推近,不做周期性闪烁。
    const chargeT = clamp01((localFrame - refs._chargeStartFrame) / Math.max(1, hitFrame - refs._chargeStartFrame));
    const dimAmount = 0.1 + chargeT * 0.55;
    const scale = 0.86 + chargeT * 0.1;
    refs.dim.style.opacity = String(dimAmount);
    refs.impactBg.style.opacity = '0';
    refs.inner.style.transform = `scale(${scale.toFixed(3)})`;
    refs.inner.classList.remove('ns-hit');
  } else {
    // 命中态:局部背景瞬间跳变 + 整体冲击缩放,光核(径向渐变)衬在
    // 数字文本下方——同一个 .ns-inner 局部层叠上下文内,z-index 低
    // 于文本,文本物理上盖在背景之上,不会被盖住。
    const sinceHit = localFrame - hitFrame;
    const intensity = expoDecay(sinceHit, 0.45); // 0..1,命中瞬间最亮,随后衰减
    const impactScale = 1 + 0.18 * expoDecay(sinceHit, 0.55);

    refs.dim.style.opacity = '0';
    refs.impactBg.style.opacity = '1';
    // 光核中心固定在内层比例坐标上(约数字文本所在高度),是帧号的
    // 纯函数,不依赖任何运行时 DOM 测量。
    refs.impactBg.style.background =
      `radial-gradient(circle at 50% 62%, rgba(91,124,250,${(0.55 * intensity).toFixed(3)}) 0%, ` +
      `rgba(91,124,250,${(0.22 * intensity).toFixed(3)}) 45%, rgba(91,124,250,0) 78%)`;

    refs.inner.style.transform = `scale(${impactScale.toFixed(3)})`;
    refs.inner.classList.add('ns-hit');
  }
}

export default {
  name: 'NumberSlam',
  LIMITS,
  validate,
  mount,
  update,
};
