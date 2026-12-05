// 舞台主循环。本文件是唯一允许把四个 API 挂到 window 的地方:
//   window.loadProject(json)
//   window.renderAtFrame(i)
//   window.validateLayout()
//   window.getMediaSlotRect(i)
//
// 正式出片与质检启动参数(原样保留,供下游直接复制到渲染/截图命令):
//   --font-render-hinting=none --disable-lcd-text --force-device-scale-factor=1
//   --disable-accelerated-2d-canvas --disable-gpu-rasterization --use-gl=angle
//   --use-angle=swiftshader --enable-unsafe-swiftshader
//
// 确定性规则(本文件负责执行,不是口号):
//   - 所有可见状态只是 (frameIndex, props) 的纯函数,这里禁止用
//     Date.now()/performance.now()/Math.random() 驱动画面。
//   - 每帧画布必须先清空再画:共享的 L2(光效)画布每帧无条件
//     ctx.reset()(或退化为 setTransform(1,0,0,1,0,0)+clearRect),
//     再调用各组件的 updateL2,组件不得依赖上一帧残留。
//   - renderAtFrame 支持任意调用顺序(正序/倒序/重复帧/跳帧再回来/
//     冷启动单帧),同一帧号必须产出同一像素结果。
//
// 本轮根因修复(对应第 2 类"同一帧不同结果"):
//   此前的调用顺序是"先同步 mount 全部场景的全部组件,再 await
//   document.fonts.ready"。问题是 document.fonts.ready 只等待*已经
//   被触发*的字体加载,不会主动帮你把所有声明过、但还没被用到的
//   字族/字重组合都抓一遍——而 mount() 阶段(包括 TitleLockup/Caption
//   的离屏图版烘焙)恰好就是"第一次用到某个字重"的时刻。如果某个
//   字重在被 mount 用到之前还没开始加载,首次渲染到它时用的是回退
//   字体度量;等后面跳到别的帧再跳回来,字体可能已经就位,同一帧的
//   文字度量就变了——这正好对应实测"倒序/跳帧/同帧两次不一致,且
//   差值死死咬在具体文字元素上"的特征。
//   修法:在创建场景管理器、挂载任何组件之前,先对设计系统里全部
//   声明过的 (字族栈 × 字重) 组合主动调用 document.fonts.load() 并
//   await 完,再 await document.fonts.ready 兜底,最后才 mount。
//
// 本次追加改动(对应第 4 类"缺字幕轨"):
//   Caption 覆盖层按要求不走场景里 inset:0 的叠放——它读的是全局帧
//   号驱动的字幕排期表(project.meta.captions),与场景边界无关,
//   所以和 ProgressNav / DemoBadge 一样,由本文件在 loadProject 时
//   挂载一次、在每次 renderAtFrame 时直接更新,不经过
//   engine/timeline.js 的场景组件分发路径。

import { buildTimeline, resolveFrame, createSceneManager, getTotalFrames } from './timeline.js';
import { createClock } from './clock.js';
import { validateLayout as runValidateLayout, SAFE_ZONE, STAGE_SIZE } from './validator.js';
import { getSfxCues } from './sfx.js';

const STAGE_WIDTH = STAGE_SIZE.width;
const STAGE_HEIGHT = STAGE_SIZE.height;

// 设计系统里实际会用到的字重,与 tokens-cartoon.css 的
// --cart-weight-title / --cart-weight-body-bold / --cart-weight-body-medium
// 保持一致。字体加载是按"字族+字重"匹配的,具体像素字号不影响是否
// 命中同一张字重的脸,所以这里用一个代表性字号(48px)统一发起加载。
const FONT_PRELOAD_WEIGHTS = [600, 700, 800];
const FONT_PRELOAD_SIZE_PX = 48;

let state = {
  project: null,
  timeline: null,
  clock: null,
  sceneManager: null,
  sfxCues: [],
  stageRootEl: null,
  sceneLayerEl: null,
  l2Canvas: null,
  l2Ctx: null,
  overlayLayerEl: null,
  overlays: {}, // { ProgressNav: {Comp, refs, root}, DemoBadge: {...}, Caption: {...} }
  debugEnabled: false,
  debugEls: null,
  lastActive: null,
};

function isDebugRequested() {
  try {
    return new URLSearchParams(window.location.search).get('debug') === '1';
  } catch {
    return false;
  }
}

function clampInt(n, min, max) {
  const v = Math.round(n);
  if (v < min) return min;
  if (v > max) return max;
  return v;
}

function getStageRoot() {
  let el = document.getElementById('stage-root');
  if (!el) {
    el = document.createElement('div');
    el.id = 'stage-root';
    document.body.appendChild(el);
  }
  return el;
}

/** 清空 stage-root 下所有子节点,重新开始一次 loadProject。 */
function resetStageDom(stageRootEl) {
  while (stageRootEl.firstChild) {
    stageRootEl.removeChild(stageRootEl.firstChild);
  }
}

function buildSceneLayer(stageRootEl) {
  const sceneLayer = document.createElement('div');
  sceneLayer.id = 'scene-layer';
  sceneLayer.style.position = 'absolute';
  sceneLayer.style.left = '0';
  sceneLayer.style.top = '0';
  sceneLayer.style.width = `${STAGE_WIDTH}px`;
  sceneLayer.style.height = `${STAGE_HEIGHT}px`;
  sceneLayer.style.zIndex = '0';
  stageRootEl.appendChild(sceneLayer);
  return sceneLayer;
}

/**
 * 共享 L2(光效)画布。位于场景内容之上、文字之下的那一层(组件
 * 内部自身的文字 DOM 节点必须用比这块画布更高的 z-index,这是
 * 组件实现的责任,不是 stage 能单方面保证的 —— 这里只固定画布
 * 本身的 z-index,供组件对齐)。每帧无条件清空。
 */
function buildL2Canvas(stageRootEl) {
  const canvas = document.createElement('canvas');
  canvas.id = 'l2-canvas';
  canvas.width = STAGE_WIDTH;
  canvas.height = STAGE_HEIGHT;
  canvas.style.position = 'absolute';
  canvas.style.left = '0';
  canvas.style.top = '0';
  canvas.style.width = `${STAGE_WIDTH}px`;
  canvas.style.height = `${STAGE_HEIGHT}px`;
  canvas.style.zIndex = '5';
  canvas.style.pointerEvents = 'none';
  stageRootEl.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  return { canvas, ctx };
}

function clearL2Canvas() {
  const { l2Ctx, l2Canvas } = state;
  if (!l2Ctx) return;
  if (typeof l2Ctx.reset === 'function') {
    l2Ctx.reset();
  } else {
    l2Ctx.setTransform(1, 0, 0, 1, 0, 0);
    l2Ctx.clearRect(0, 0, l2Canvas.width, l2Canvas.height);
  }
}

function buildOverlayLayer(stageRootEl) {
  const el = document.createElement('div');
  el.id = 'overlay-layer';
  el.style.position = 'absolute';
  el.style.left = '0';
  el.style.top = '0';
  el.style.width = `${STAGE_WIDTH}px`;
  el.style.height = `${STAGE_HEIGHT}px`;
  el.style.zIndex = '20';
  stageRootEl.appendChild(el);
  return el;
}

function buildDebugPanel(stageRootEl) {
  const panel = document.createElement('div');
  panel.id = 'debug-panel';
  panel.style.position = 'absolute';
  panel.style.left = '0';
  panel.style.top = '0';
  panel.style.width = `${STAGE_WIDTH}px`;
  panel.style.height = `${STAGE_HEIGHT}px`;
  panel.style.zIndex = '999';
  panel.style.pointerEvents = 'none';
  panel.style.transition = 'opacity 120ms ease-out';

  const safeBox = document.createElement('div');
  safeBox.id = 'debug-safe-box';
  safeBox.style.position = 'absolute';
  safeBox.style.left = `${SAFE_ZONE.x}px`;
  safeBox.style.top = `${SAFE_ZONE.y}px`;
  safeBox.style.width = `${SAFE_ZONE.width}px`;
  safeBox.style.height = `${SAFE_ZONE.height}px`;
  safeBox.style.border = '2px solid #FF2D55';
  safeBox.style.boxSizing = 'border-box';
  panel.appendChild(safeBox);

  const hud = document.createElement('div');
  hud.id = 'debug-hud';
  hud.style.position = 'absolute';
  hud.style.left = '16px';
  hud.style.top = '4px';
  hud.style.padding = '6px 10px';
  hud.style.background = 'rgba(0,0,0,0.6)';
  hud.style.color = '#fff';
  hud.style.font = '600 20px monospace';
  hud.style.pointerEvents = 'none';
  panel.appendChild(hud);

  const sliderWrap = document.createElement('div');
  sliderWrap.id = 'debug-slider-wrap';
  sliderWrap.style.position = 'absolute';
  sliderWrap.style.left = '16px';
  sliderWrap.style.bottom = '16px';
  sliderWrap.style.width = `${STAGE_WIDTH - 32}px`;
  sliderWrap.style.pointerEvents = 'auto';

  const slider = document.createElement('input');
  slider.id = 'debug-frame-slider';
  slider.type = 'range';
  slider.min = '0';
  slider.step = '1';
  slider.style.width = '100%';
  slider.addEventListener('input', () => {
    window.renderAtFrame(parseInt(slider.value, 10));
  });
  sliderWrap.appendChild(slider);
  panel.appendChild(sliderWrap);

  stageRootEl.appendChild(panel);
  return { panel, safeBox, hud, slider };
}

function updateDebugPanel(frameIndex, totalFrames) {
  if (!state.debugEnabled || !state.debugEls) return;
  const { hud, slider } = state.debugEls;
  slider.max = String(Math.max(0, totalFrames - 1));
  if (slider.value !== String(frameIndex)) slider.value = String(frameIndex);
  const barBeat = state.clock ? state.clock.formatBarBeat(frameIndex) : '-';
  hud.textContent = `Frame ${frameIndex}/${totalFrames - 1}  Bar:Beat ${barBeat}`;
}

/**
 * 读取 tokens-cartoon.css 里声明的两套字族栈(CJK / 英文),与设计
 * 系统里实际使用的字重做笛卡尔积,逐一调用 document.fonts.load()
 * 并收集所有 Promise。读取用 getComputedStyle,不在本文件里重复
 * 硬编码一份字族字符串,避免两处字体声明失去同步。
 */
function collectFontLoadPromises() {
  const rootStyle = getComputedStyle(document.documentElement);
  const familyStacks = [
    rootStyle.getPropertyValue('--cart-font-family'),
    rootStyle.getPropertyValue('--cart-font-family-en'),
  ]
    .map((s) => s.trim())
    .filter(Boolean);

  const promises = [];
  familyStacks.forEach((stack) => {
    FONT_PRELOAD_WEIGHTS.forEach((weight) => {
      const fontSpec = `${weight} ${FONT_PRELOAD_SIZE_PX}px ${stack}`;
      try {
        promises.push(
          document.fonts.load(fontSpec).catch(() => {
            // 某个字重确实不存在时 load 会被拒绝,这里吞掉不阻塞,
            // 不代表加载"成功",只代表不让一次失败卡住整个预加载。
          })
        );
      } catch {
        // 极少数环境 FontFaceSet.load 对非法 spec 会同步抛错,
        // 同样吞掉,不影响后续兜底的 document.fonts.ready。
      }
    });
  });
  return promises;
}

/**
 * 在挂载任何组件之前,保证字体处于确定状态:先对设计系统声明过的
 * 全部字族×字重组合发起加载并等待完成,再用 document.fonts.ready
 * 兜底等一次"浏览器自己触发过的加载"。两步都做,且都在
 * createSceneManager 之前——这是消除"同一帧因先后调用顺序不同而
 * 结果不同"的关键顺序,不是可选的优化项。
 */
async function ensureFontsReady() {
  if (!document.fonts) return;
  const loadPromises = collectFontLoadPromises();
  try {
    await Promise.allSettled(loadPromises);
  } catch {
    // Promise.allSettled 本身不会抛错;这里只是防御性保留。
  }
  if (typeof document.fonts.ready === 'object' || typeof document.fonts.ready?.then === 'function') {
    try {
      await document.fonts.ready;
    } catch {
      // 字体接口异常时不阻塞加载,按系统回退字体继续。
    }
  }
}

async function importComponent(type) {
  const mod = await import(`../components/${type}.js`);
  const Comp = mod.default;
  if (!Comp || typeof Comp.mount !== 'function') {
    throw new Error(`组件模块 ${type}.js 未导出合法的 default { name, validate, mount, update }`);
  }
  if (Comp.name && Comp.name !== type) {
    throw new Error(`组件 ${type}.js 的 name 字段(${Comp.name})与文件名不一致`);
  }
  return Comp;
}

function collectSceneComponentTypes(project) {
  const set = new Set();
  (project.scenes || []).forEach((scene) => {
    (scene.components || []).forEach((c) => set.add(c.type));
  });
  return Array.from(set);
}

/**
 * window.loadProject(json):接收对象或 JSON 字符串,建时间轴、
 * 校验、挂载所有场景组件与持久覆盖层、预加载资源,按
 * meta.bpm / meta.bpmOffsetSec 创建时钟。
 */
async function loadProject(json) {
  const project = typeof json === 'string' ? JSON.parse(json) : json;

  if (!project || !project.meta || !project.meta.bpm) {
    throw new Error('loadProject: project.meta.bpm 缺失,无法创建时钟');
  }
  if (!Number.isInteger(project.fps) || project.fps <= 0) {
    throw new Error('loadProject: project.fps 必须为正整数');
  }

  const timeline = buildTimeline(project);
  const clock = createClock({
    fps: project.fps,
    bpm: project.meta.bpm,
    offsetSec: project.meta.bpmOffsetSec || 0,
  });
  const sfxCues = getSfxCues(project);

  const stageRootEl = getStageRoot();
  resetStageDom(stageRootEl);
  stageRootEl.style.position = 'relative';
  stageRootEl.style.width = `${STAGE_WIDTH}px`;
  stageRootEl.style.height = `${STAGE_HEIGHT}px`;
  stageRootEl.style.overflow = 'hidden';
  stageRootEl.style.left = '0';
  stageRootEl.style.top = '0';

  const sceneLayerEl = buildSceneLayer(stageRootEl);
  const { canvas: l2Canvas, ctx: l2Ctx } = buildL2Canvas(stageRootEl);
  const overlayLayerEl = buildOverlayLayer(stageRootEl);

  const debugEnabled = isDebugRequested();
  const debugEls = debugEnabled ? buildDebugPanel(stageRootEl) : null;

  const sceneTypes = collectSceneComponentTypes(project);
  const registryEntries = await Promise.all(
    sceneTypes.map(async (type) => [type, await importComponent(type)])
  );
  const componentRegistry = Object.fromEntries(registryEntries);

  // 持久覆盖层组件(ProgressNav 始终挂载;DemoBadge 仅 mock===true;
  // Caption 始终挂载,读取全局字幕排期)在字体就位之前先 import 好
  // (import 只加载模块,不触发 mount/烘焙,与字体时序无关)。
  const ProgressNavComp = await importComponent('ProgressNav');
  const DemoBadgeComp = project.meta.mock === true ? await importComponent('DemoBadge') : null;
  const CaptionComp = await importComponent('Caption');

  // 关键顺序:字体就位必须发生在下面 createSceneManager / 覆盖层
  // mount 之前,否则就会复现"同一帧因调用顺序不同而结果不同"。
  await ensureFontsReady();

  const ctx = {
    stageEl: sceneLayerEl,
    clock,
    l2Ctx,
    l2Canvas,
    fps: project.fps,
    meta: project.meta,
    getAsset: () => null, // 纯矢量模板,不加载外部图片资源
  };

  const sceneManager = createSceneManager(timeline, ctx, componentRegistry);

  // 持久覆盖层挂载。
  const overlays = {};
  {
    const root = document.createElement('div');
    root.id = 'overlay-progressnav';
    root.style.position = 'absolute';
    root.style.inset = '0';
    overlayLayerEl.appendChild(root);
    const refs = ProgressNavComp.mount({ ...ctx, root }, { chapters: project.meta.chapters || [] });
    overlays.ProgressNav = { Comp: ProgressNavComp, refs, root };
  }
  if (DemoBadgeComp) {
    const root = document.createElement('div');
    root.id = 'demo-badge';
    root.style.position = 'absolute';
    root.style.inset = '0';
    overlayLayerEl.appendChild(root);
    const refs = DemoBadgeComp.mount({ ...ctx, root }, {});
    overlays.DemoBadge = { Comp: DemoBadgeComp, refs, root };
  }
  {
    // Caption 刻意不走 engine/timeline.js 的场景组件分发路径——它读的
    // 是全局帧号驱动的字幕排期表(project.meta.captions),与场景边界
    // 无关,和 ProgressNav 一样是一次挂载、每帧直接 update 的覆盖层。
    const root = document.createElement('div');
    root.id = 'overlay-caption';
    root.style.position = 'absolute';
    root.style.inset = '0';
    overlayLayerEl.appendChild(root);
    const refs = CaptionComp.mount({ ...ctx, root }, { captions: project.meta.captions || [] });
    overlays.Caption = { Comp: CaptionComp, refs, root };
  }

  state = {
    project,
    timeline,
    clock,
    sceneManager,
    sfxCues,
    stageRootEl,
    sceneLayerEl,
    l2Canvas,
    l2Ctx,
    overlayLayerEl,
    overlays,
    debugEnabled,
    debugEls,
    lastActive: null,
  };

  return { totalFrames: timeline.totalFrames };
}

function buildOverlayCtx() {
  return {
    stageEl: state.overlayLayerEl,
    clock: state.clock,
    l2Ctx: state.l2Ctx,
    l2Canvas: state.l2Canvas,
    fps: state.project.fps,
    meta: state.project.meta,
  };
}

/**
 * window.renderAtFrame(i):把画面精确打到第 i 帧(0 起)。
 * 纯函数式推进 —— 可随机顺序 / 倒序 / 同帧连打 / 跳帧再跳回,
 * 结果必须一致,因为每次调用都从 (frameIndex) 重新计算全部状态,
 * 不依赖"上一次调用是第几帧"。字体就位已经在 loadProject 阶段
 * 一次性解决,这里不再有任何与字体相关的异步分支。
 */
function renderAtFrame(frameIndex) {
  if (!state.timeline) {
    throw new Error('renderAtFrame: 尚未 loadProject');
  }
  const total = state.timeline.totalFrames;
  const idx = clampInt(frameIndex, 0, total - 1);

  // 每帧画布必须先清空再画,组件不得依赖上一帧残留。
  clearL2Canvas();

  const active = state.sceneManager.renderFrame(idx);
  state.lastActive = active;

  if (state.overlays.ProgressNav) {
    const ov = state.overlays.ProgressNav;
    ov.Comp.update(
      { ...buildOverlayCtx(), refs: ov.refs, root: ov.root },
      { chapters: state.project.meta.chapters || [] },
      { localFrame: idx, globalFrame: idx, totalFrames: total }
    );
  }
  if (state.overlays.DemoBadge) {
    const ov = state.overlays.DemoBadge;
    ov.Comp.update(
      { ...buildOverlayCtx(), refs: ov.refs, root: ov.root },
      {},
      { localFrame: idx, globalFrame: idx }
    );
  }
  if (state.overlays.Caption) {
    const ov = state.overlays.Caption;
    ov.Comp.update(
      { ...buildOverlayCtx(), refs: ov.refs, root: ov.root },
      { captions: state.project.meta.captions || [] },
      { localFrame: idx, globalFrame: idx }
    );
  }

  updateDebugPanel(idx, total);

  return idx;
}

/**
 * window.validateLayout():必须在某次 renderAtFrame 之后调用,
 * 校验的是"当前已经打到某一帧"的 DOM 状态。
 */
function validateLayout() {
  return runValidateLayout();
}

/**
 * window.getMediaSlotRect(i):纯函数式查询 —— 不依赖是否先调用过
 * renderAtFrame,直接用 resolveFrame 推算第 i 帧活跃的场景与组件,
 * 调用其 getMediaSlot(refs, props, state) 取相对 1080x1920 画布的槛位。
 * 若当前帧没有任何组件实现 getMediaSlot,返回 visible:false 的空槛位。
 */
function getMediaSlotRect(frameIndex) {
  const empty = { visible: false, x: 0, y: 0, width: 0, height: 0, borderRadius: 0, assetPath: null };
  if (!state.timeline || !state.sceneManager) return empty;

  const total = state.timeline.totalFrames;
  const idx = clampInt(frameIndex, 0, total - 1);
  const active = resolveFrame(state.timeline, idx);

  for (const entry of active) {
    const sceneState = state.sceneManager.sceneState[entry.sceneIndex];
    if (!sceneState) continue;
    for (const mounted of sceneState.mountedComponents) {
      if (typeof mounted.Comp.getMediaSlot === 'function') {
        const slot = mounted.Comp.getMediaSlot(mounted.refs, mounted.def.props || {}, {
          localFrame: entry.localFrame,
          globalFrame: idx,
        });
        if (slot && slot.visible) return slot;
      }
    }
  }
  return empty;
}

window.loadProject = loadProject;
window.renderAtFrame = renderAtFrame;
window.validateLayout = validateLayout;
window.getMediaSlotRect = getMediaSlotRect;

export { loadProject, renderAtFrame, validateLayout, getMediaSlotRect, getTotalFrames };
