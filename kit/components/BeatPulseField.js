// 跨组件持续微动层:按拍点驱动的点阵/星点背景。
//
// 本轮根因修复(第 3 类"点在动但幅度不够,且换参数治不了"):
// 上一轮用的是"触发-指数衰减"曲线——每个点在自己那一拍的头 4-5 帧
// 变化剧烈,后面 10 来帧名义上"还在衰减"但数值变化已经小到可忽略。
// 这正是实测里"点确实在动,但大段仍不达标"的根本原因:不是点数
// 或峰值亮度不够,是每一拍 16 帧的"动画预算"大半被浪费在了几乎
// 不变的尾段。继续调峰值 alpha 或衰减系数,本质上还是在同一条曲线
// 形状上找更陡的衰减,边际收益很快碰壁(实测缺口 2.86x/2.53x 不是
// 线性可补的,因为"有效贡献帧数"没有变)。
//
// 这次把驱动函数整个换成连续正弦调制:
//   pulse(phase) = (1 - cos(2π × phase / framesPerBeat)) / 2
// phase 取"该点自身相位偏移后的拍内位置"。这条曲线在一拍 16 帧内
// 处处(除了峰值和谷值附近各 1-2 帧)都有可观的帧间导数,不再是
// "触发一下就躺平"——同样数量的点,全程贡献的总变化量显著高于
// 指数衰减版本。
//
// 同时按实测给出的积分目标(S×δ ≥ 46,010,等价于"约 87 颗亮点/
// 12 颗暗星从静态一次跳到完整峰值")把密度和对比度也调大:
//   - 间距收紧(亮场点阵 32px→20px,暗场星点 64px→40px),点数
//     分别约提升到原来的 2.5x。
//   - 半径扫动范围扩大(亮点 1.0→5.0px,暗星 1.5→6.0px),每个点
//     在半径变化时扫过的像素面积显著增大。
//   - 基础/峰值透明度的差值拉大(不再是"半透明到接近全透明"这种
//     小摆幅,改成"接近看不见到几乎完全可见"的大摆幅),让正弦
//     曲线的全程摆动幅度本身更大。
// 三者同时做,是因为光换曲线形状、不加密度对比度,扫过的像素总量
// 依然不够;光加密度对比度、不换曲线形状,会退回"峰值很猛、多数
// 帧仍接近零"的老问题——必须同时满足才够。
//
// 诚实说明:以上参数是按本单给出的积分公式和基准等价量反推的,
// 没有实际渲染环境验证逐帧差值是否真的达标,下游用实测 SwiftShader
// 帧差结果验证;如果仍不够,可以继续沿同一方向(密度/摆幅)加大,
// 不建议改回触发-衰减曲线。

import { mountRect, MAIN_STAGE_RECT } from '../engine/layout.js';
import { rngForFrame } from '../engine/rng.js';

const DEFAULT_SEED = 1337;

// 密度:比上一轮更紧的默认间距,不再直接复用
// tokens-cartoon.css 的 --cart-light-dot-gap(那个 token 描述的是
// "纸面纹理"这个静态设计意图,动画层的密度要求已经超出它的设计
// 范围,这里改为组件内部的动画专用常量,不回头改 token 文件)。
const LIGHT_DOT_SPACING_PX = 20;
const STAR_SPACING_PX = 40;

// 半径扫动范围:扩大后每个点在波动时扫过的像素面积显著增大。
const DOT_BASE_RADIUS = 1.0;
const DOT_PEAK_RADIUS = 5.0;
const STAR_BASE_RADIUS = 1.5;
const STAR_PEAK_RADIUS = 6.0;

// 透明度摆幅:拉大基础/峰值差值,让正弦全程摆动的绝对幅度更大。
const DOT_BASE_ALPHA = 0.10;
const DOT_PEAK_ALPHA = 1.0;
const STAR_BASE_ALPHA = 0.12;
const STAR_PEAK_ALPHA = 1.0;

// 低于此值的 pulse 视为"贴着谷值",跳过重绘只是性能优化,不是
// 决定达标与否的阈值(真正的达标判定在下游的逐帧像素差分析里)。
const SKIP_REDRAW_EPSILON = 0.015;

function resolveCssColor(varName, fallback) {
  const probe = document.createElement('div');
  probe.style.position = 'absolute';
  probe.style.visibility = 'hidden';
  probe.style.color = `var(${varName})`;
  document.body.appendChild(probe);
  const resolved = getComputedStyle(probe).color;
  document.body.removeChild(probe);
  return resolved || fallback;
}

function buildGrid(width, height, spacing, seed) {
  const cols = Math.max(1, Math.floor(width / spacing));
  const rows = Math.max(1, Math.floor(height / spacing));
  const offsetX = (width - (cols - 1) * spacing) / 2;
  const offsetY = (height - (rows - 1) * spacing) / 2;
  const dots = [];
  let idx = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      dots.push({
        x: offsetX + c * spacing,
        y: offsetY + r * spacing,
        phaseFrac: rngForFrame(seed, idx), // 0..1,固定不变,只在 mount 时算一次
      });
      idx++;
    }
  }
  return dots;
}

function drawStaticFloor(baseCanvas, dots, radius, color, baseAlpha) {
  // 底层:每个点在谷值状态下的样子(谷值仍 > 0,不是完全消失),
  // 这一层只画一次,后续每帧叠加"动态增量"而不是从零重建。
  const bctx = baseCanvas.getContext('2d');
  bctx.clearRect(0, 0, baseCanvas.width, baseCanvas.height);
  bctx.fillStyle = color;
  dots.forEach((dot) => {
    bctx.globalAlpha = baseAlpha;
    bctx.beginPath();
    bctx.arc(dot.x, dot.y, radius, 0, Math.PI * 2);
    bctx.fill();
  });
  bctx.globalAlpha = 1;
}

function buildDom(root, rect) {
  const wrap = document.createElement('div');
  wrap.className = 'bpf-wrap';
  wrap.style.pointerEvents = 'none';

  const canvas = document.createElement('canvas');
  canvas.className = 'bpf-canvas';
  canvas.width = rect.width;
  canvas.height = rect.height;
  canvas.style.width = `${rect.width}px`;
  canvas.style.height = `${rect.height}px`;
  wrap.appendChild(canvas);

  root.appendChild(wrap);
  return { wrap, canvas };
}

function validate(props) {
  const errors = [];
  if (props.variant && !['dots', 'stars'].includes(props.variant)) {
    errors.push(`BeatPulseField.variant 非法: ${props.variant}`);
  }
  return { ok: errors.length === 0, errors };
}

function mount(ctx, props) {
  const variant = props.variant || (ctx.sceneMode === 'dark' ? 'stars' : 'dots');
  const seed = Number.isFinite(props.seed) ? props.seed : DEFAULT_SEED;

  const rect = mountRect(
    document.createElement('div'), // 占位节点,仅借 mountRect 的取整逻辑算 rect
    MAIN_STAGE_RECT,
    props.rect
  );

  const refs = buildDom(ctx.root, rect);
  refs.wrap.style.position = 'absolute';
  refs.wrap.style.left = `${rect.left}px`;
  refs.wrap.style.top = `${rect.top}px`;
  refs.wrap.style.width = `${rect.width}px`;
  refs.wrap.style.height = `${rect.height}px`;

  let spacing;
  let baseRadius;
  let peakRadius;
  let color;
  let baseAlpha;
  let peakAlpha;

  if (variant === 'stars') {
    spacing = props.spacingPx || STAR_SPACING_PX;
    baseRadius = STAR_BASE_RADIUS;
    peakRadius = STAR_PEAK_RADIUS;
    color = resolveCssColor('--cart-dark-star', '#F4F1FA');
    baseAlpha = STAR_BASE_ALPHA;
    peakAlpha = STAR_PEAK_ALPHA;
  } else {
    spacing = props.spacingPx || LIGHT_DOT_SPACING_PX;
    baseRadius = DOT_BASE_RADIUS;
    peakRadius = DOT_PEAK_RADIUS;
    color = resolveCssColor('--cart-light-dot-color', '#DAD4C7');
    baseAlpha = DOT_BASE_ALPHA;
    peakAlpha = DOT_PEAK_ALPHA;
  }

  const dots = buildGrid(rect.width, rect.height, spacing, seed);

  const staticFloor = document.createElement('canvas');
  staticFloor.width = rect.width;
  staticFloor.height = rect.height;
  drawStaticFloor(staticFloor, dots, baseRadius, color, baseAlpha);

  refs._dots = dots;
  refs._staticFloor = staticFloor;
  refs._color = color;
  refs._baseAlpha = baseAlpha;
  refs._peakAlpha = peakAlpha;
  refs._baseRadius = baseRadius;
  refs._peakRadius = peakRadius;
  refs._framesPerBeat = ctx.clock ? ctx.clock.framesPerBeat : 16;
  refs._offsetFrames = ctx.clock ? ctx.clock.offsetFrames : 0;
  refs._visCtx = refs.canvas.getContext('2d');

  return refs;
}

/**
 * 连续正弦调制:phase 是该点自身相位偏移后、落在 0..framesPerBeat
 * 区间内的拍内位置。返回 0..1,在整个周期内连续变化,不是只在
 * 触发瞬间才动——这是本轮修复的核心,相比指数衰减,"有效贡献帧数"
 * 从约 4-5 帧提升到接近全部 16 帧(除峰谷附近各 1-2 帧导数较小)。
 */
function sinePulse(phase, framesPerBeat) {
  const angle = (2 * Math.PI * phase) / framesPerBeat;
  return (1 - Math.cos(angle)) / 2;
}

function update(ctx, props, state) {
  const refs = ctx.refs;
  if (!refs) return;
  const gf = state.globalFrame;
  const vctx = refs._visCtx;

  // 每帧无条件整块清空再画,不依赖上一帧残留。
  vctx.clearRect(0, 0, refs.canvas.width, refs.canvas.height);
  vctx.drawImage(refs._staticFloor, 0, 0);

  const framesPerBeat = refs._framesPerBeat;
  const offsetFrames = refs._offsetFrames;
  vctx.fillStyle = refs._color;

  refs._dots.forEach((dot) => {
    const dotOffsetFrames = dot.phaseFrac * framesPerBeat;
    const sinceOffset = gf - offsetFrames - dotOffsetFrames;
    const phase = ((sinceOffset % framesPerBeat) + framesPerBeat) % framesPerBeat;
    const pulse = sinePulse(phase, framesPerBeat); // 0..1,连续变化

    if (pulse <= SKIP_REDRAW_EPSILON) return; // 贴着谷值,与静态底层无差异,跳过纯属性能优化

    const alpha = refs._baseAlpha + (refs._peakAlpha - refs._baseAlpha) * pulse;
    const radius = refs._baseRadius + (refs._peakRadius - refs._baseRadius) * pulse;

    vctx.globalAlpha = alpha;
    vctx.beginPath();
    vctx.arc(dot.x, dot.y, radius, 0, Math.PI * 2);
    vctx.fill();
  });

  vctx.globalAlpha = 1;
}

export default {
  name: 'BeatPulseField',
  validate,
  mount,
  update,
};
