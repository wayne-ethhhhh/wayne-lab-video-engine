// 纯函数缓动库。所有函数的输入 t 必须限定在 [0,1](调用方先做
// 归一化:(frameIndex - startFrame) / durationFrames,并 clamp01),
// 输出亦在有限范围内,不依赖任何外部状态、时间或随机数。
// 正式画面的运动一律通过这些函数在 mount/update 里按帧计算出
// transform / 数值,不允许用 CSS transition 或 @keyframes 代替。

export function clamp01(t) {
  if (t < 0) return 0;
  if (t > 1) return 1;
  return t;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function linear(t) {
  return clamp01(t);
}

export function easeOutCubic(t) {
  const x = clamp01(t);
  const inv = 1 - x;
  return 1 - inv * inv * inv;
}

export function easeInCubic(t) {
  const x = clamp01(t);
  return x * x * x;
}

export function easeInOutCubic(t) {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function easeOutQuad(t) {
  const x = clamp01(t);
  return 1 - (1 - x) * (1 - x);
}

/**
 * 带轻微过冲的 ease-out,用于卡片入场 scale 1.00→1.06→1.00 这类效果。
 * overshoot 推荐 0.35~0.5,越大回弹越明显。t=0 时返回 0,t=1 时回到 1,
 * 中段会短暂超过 1。
 */
export function easeOutBack(t, overshoot = 0.4) {
  const x = clamp01(t);
  const c1 = overshoot;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/**
 * 指数衰减,t 为"距触发点的归一化时间"(0 起,不要求 ≤1 上限,
 * 但一般配合拍点衰减使用,数值越大衰减越快)。用于拍点脉冲、
 * 命中后的回收曲线等。
 */
export function expoDecay(t, k = 1) {
  return Math.exp(-k * Math.max(0, t));
}

/**
 * 把 easeOutBack 的"短暂过冲"打包成一个可直接当 scale 使用的曲线:
 * 0..peakT 用 easeOut 冲到 peakScale,peakT..1 用 easeInOut 回落到 1。
 * 用于"入场 0.5~0.6s,过冲 80~120ms 内回收,不二次弹"的卡片动效。
 */
export function overshootScale(t, peakScale = 1.06, peakT = 0.72) {
  const x = clamp01(t);
  if (x <= peakT) {
    const local = peakT === 0 ? 1 : x / peakT;
    return lerp(1, peakScale, easeOutCubic(local));
  }
  const local = (x - peakT) / (1 - peakT || 1);
  return lerp(peakScale, 1, easeInOutCubic(local));
}
