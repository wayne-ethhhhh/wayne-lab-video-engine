// 音效轨读取。引擎本身不做混音、也绝不在 renderAtFrame 里播放
// 任何音频 —— 这里只负责把 project.meta.sfx 整理成下游可按帧对齐
// 读取的数据结构,真正的音频合成在渲染管线之外完成。
//
// cue 命名约定(短英文,固定词表):
//   power  开场
//   tick   逐条出现(清单 / 对话消息逐条浮现)
//   paper  卡片或海报入场
//   slam   数字砸下(全片必有一条在第 510 帧)
//   click  对勾或状态确认
//   error  划错 / 警告

export const SFX_CUE_NAMES = ['power', 'tick', 'paper', 'slam', 'click', 'error'];

/**
 * 从工程对象里取出音效轨,按 atFrame 升序返回一份新数组(不修改
 * 原始 project.meta.sfx)。
 * @param {object} project
 * @returns {Array<{atFrame:number, cue:string}>}
 */
export function getSfxCues(project) {
  const raw = (project && project.meta && Array.isArray(project.meta.sfx)) ? project.meta.sfx : [];
  return [...raw]
    .filter((c) => c && Number.isFinite(c.atFrame) && typeof c.cue === 'string')
    .sort((a, b) => a.atFrame - b.atFrame);
}

/** 精确命中某一帧的 cue(可能为 null)。*/
export function getSfxCueAtFrame(cues, frameIndex) {
  return cues.find((c) => c.atFrame === frameIndex) || null;
}

/** 落在 [startFrame, endFrameInclusive] 区间内的所有 cue。*/
export function getSfxCuesInRange(cues, startFrame, endFrameInclusive) {
  return cues.filter((c) => c.atFrame >= startFrame && c.atFrame <= endFrameInclusive);
}

/** 校验音效轨是否覆盖了第 510 帧的 slam(演示片硬性要求)。*/
export function hasRequiredSlamCue(cues, hitFrame = 510) {
  return cues.some((c) => c.atFrame === hitFrame && c.cue === 'slam');
}
