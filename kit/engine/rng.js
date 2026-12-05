// 确定性伪随机数发生器。禁止在正式画面逐帧渲染中使用 Math.random
// 或任何依赖系统时间 / 调用历史的随机源,所有随机效果必须用带种子的
// 线性同余发生器(LCG),保证同一 seed 产出的序列永远一致。
//
// 用法:
//   const rand = createLcg(12345);
//   const v0 = rand(); // 0..1 之间的浮点数
//   const v1 = rand(); // 下一个
//
// 若需要"给定帧号取一个稳定的伪随机值"(而不是消耗一个可变序列),
// 使用 rngForFrame(seed, frameIndex),它每次调用都从同一状态出发,
// 对同一 (seed, frameIndex) 永远返回同一个值 —— 这是满足"同一帧
// 连打两次结果一致"验收的关键写法,不要用 createLcg 的流式序列去
// 驱动按帧取值的效果。

/**
 * 创建一个流式 LCG 生成器。仅用于"一次性初始化时挑一批稳定参数"
 * 这类场景(例如组件 mount 时为若干装饰元素各自分配一个固定抖动量),
 * 不要用它在 update/renderAtFrame 里按帧调用并保留跨帧状态。
 * @param {number} seed 32 位整数种子
 * @returns {() => number} 每次调用返回 [0,1) 的下一个伪随机数
 */
export function createLcg(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
    return a / 4294967296;
  };
}

/**
 * 纯函数版随机数:给定 seed 与一个整数 index(通常是帧号或元素序号),
 * 返回一个稳定、可重复的 [0,1) 浮点数,不保留任何跨调用状态。
 * 内部对 (seed, index) 做一次哈希混合后再跑一步 LCG。
 * @param {number} seed
 * @param {number} index
 * @returns {number}
 */
export function rngForFrame(seed, index) {
  let a = (seed >>> 0) ^ (Math.imul(index + 1, 0x9e3779b9) >>> 0);
  a = (Math.imul(a ^ (a >>> 15), 1664525) + 1013904223) >>> 0;
  a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
  return a / 4294967296;
}

/**
 * 从稳定随机数映射到 [min, max) 区间,便于给装饰元素分配固定的
 * 位置抖动、延迟、尺寸等,同样要求可重复。
 */
export function rngRange(seed, index, min, max) {
  const t = rngForFrame(seed, index);
  return min + t * (max - min);
}
