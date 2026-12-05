// 拍点时钟。全片唯一的节拍真相来源,所有组件的"按拍出现"都要
// 经过这里算出的拍号 / 拍内相位 / 拍点脉冲,不允许自己按 frameIndex
// 瞎凑整除关系。bpm 与 offsetSec 来自工程头 meta,不做"自动识别"
// 式的拍速探测或四舍五入。

/**
 * @param {object} opts
 * @param {number} [opts.fps=30]
 * @param {number} opts.bpm
 * @param {number} [opts.offsetSec=0] 第一拍相对第 0 帧的秒偏移
 */
export function createClock({ fps = 30, bpm, offsetSec = 0 } = {}) {
  if (!bpm || bpm <= 0) throw new Error('createClock: bpm 必须为正数');

  const framesPerBeat = (60 / bpm) * fps;
  const offsetFrames = offsetSec * fps; // 保留小数,不四舍五入
  const beatsPerBar = 4;
  const framesPerBar = framesPerBeat * beatsPerBar;

  /** 第 n 拍(从 0 计)对应的全局帧号,允许小数 */
  function frameAtBeat(n) {
    return offsetFrames + n * framesPerBeat;
  }

  /** frameIndex 扣除偏移后,落在当前这一拍内的相位(0..framesPerBeat) */
  function beatPhase(frameIndex) {
    const sinceOffset = frameIndex - offsetFrames;
    return ((sinceOffset % framesPerBeat) + framesPerBeat) % framesPerBeat;
  }

  /** frameIndex 所处的拍序号(从 0 起,可为负表示偏移之前) */
  function getBeatIndex(frameIndex) {
    const sinceOffset = frameIndex - offsetFrames;
    return Math.floor(sinceOffset / framesPerBeat);
  }

  /** 返回 { bar, beat },均为从 0 起的整数 */
  function getBarBeat(frameIndex) {
    const beatIndex = getBeatIndex(frameIndex);
    const bar = Math.floor(beatIndex / beatsPerBar);
    const beat = ((beatIndex % beatsPerBar) + beatsPerBar) % beatsPerBar;
    return { bar, beat };
  }

  /** 调试面板用的 "Bar:Beat" 文本,bar/beat 从 1 起显示更符合直觉 */
  function formatBarBeat(frameIndex) {
    const { bar, beat } = getBarBeat(frameIndex);
    return `${bar + 1}:${beat + 1}`;
  }

  /**
   * 拍点脉冲:先扣偏移再对一拍取模,再做指数衰减。
   * frameIndex 恰好落在某一拍起点时(即 beatPhase===0)脉冲为 1.0,
   * 随后随相位增长指数衰减到 0。decay 控制衰减速度。
   */
  function getBeatPulse(frameIndex, decay = 0.35) {
    const phase = beatPhase(frameIndex);
    return Math.exp(-decay * phase);
  }

  /** frameIndex 是否落在拍点网格上(误差 ≤ toleranceFrames) */
  function isOnGrid(frameIndex, toleranceFrames = 0.5) {
    const phase = beatPhase(frameIndex);
    const distance = Math.min(phase, framesPerBeat - phase);
    return distance <= toleranceFrames;
  }

  return {
    fps,
    bpm,
    offsetSec,
    framesPerBeat,
    framesPerBar,
    offsetFrames,
    beatsPerBar,
    frameAtBeat,
    beatPhase,
    getBeatIndex,
    getBarBeat,
    formatBarBeat,
    getBeatPulse,
    isOnGrid,
  };
}
