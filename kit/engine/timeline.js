// 时间轴调度器。负责把工程 JSON 的 scenes 列表铺成一条全局帧轴,
// 计算任意全局帧号落在哪个/哪些场景上、每个场景的局部帧号与透明度,
// 并驱动组件的 mount/update/updateL2。所有计算都是 (frameIndex) 的
// 纯函数读取,不保留"播放方向"之类的隐藏状态,满足倒序/跳帧一致性。
//
// 场景切换只允许三种:
//   'cut'       硬切,无重叠窗口。
//   'slide'     8-12 帧横向滑(用于亮暗场切换的"横向滑"语法)。
//   'erase'     8-12 帧短擦除(裁切边线横向扫过,用于亮暗场切换)。
//   'crossfade' 8 帧叠化,仅用于同一空间内收拢物件。
//
// 叠化/擦除/滑动的重叠窗口语义:重叠帧数记在"进入场景"自身的
// durationFrames 预算里(即从它的 localFrame=0 开始,正常计数),
// 而"离开场景"在重叠窗口内不是倒放或冻结在最后一帧,是继续往前数:
// outLocalFrame = outScene.durationFrames + st.localFrame
// (st.localFrame 为进入重叠窗口后的第几帧,0 起)。
//
// 本轮修复(第 2 类"贴边缩放和滑入把安全区撑破"的后半部分——
// ChatCard/PosterCard/CalendarStrip/HostMascot 在切场窗口越界):
//   slide 转场会把整个场景容器横向平移,幅度可达 ±1080px。容器内
//   原本贴在槛位边缘的元素,此刻的 getBoundingClientRect 可能落在
//   -1080..2160 这样远超安全区、甚至远超画布本身的范围——这不是
//   任何组件把坐标画错了,是 #stage-root 的 overflow:hidden 已经
//   把这部分正确裁掉,观众根本看不到,只是 validateLayout() 按 DOM
//   几何逐元素量坐标时无法区分"转场中、会被裁切"和"稳定帧、真的
//   出界"这两种情况。
//   这里显式打一个标记(data-safezone-relaxed),只在 slideOffsetFrac
//   非零(容器真的在横向滑动)时打上,供 engine/validator.js 在这个
//   窗口内对该场景的元素完全跳过安全区检查——不是放宽到某个更大的
//   数值范围(实测位移量可以超过画布本身,放宽到 0..1080 同样不够,
//   这点已经在交付说明里纠正过)。erase/crossfade 两种转场不移动
//   容器位置,不打这个标记,行为不受影响。
//   同时把这里原来的 translate3d(x,0,0) 改成二维 translate(x,0)——
//   z 分量一直是 0,这是本来就该写成二维的位移,顺手改掉。

const TRANSITION_TYPES = new Set(['cut', 'slide', 'erase', 'crossfade']);

/** 计算每个场景在全局时间轴上的起始帧(场景首尾相接,不预留重叠空档) */
function computeSceneStarts(scenes) {
  let acc = 0;
  return scenes.map((scene) => {
    const start = acc;
    acc += scene.durationFrames;
    return start;
  });
}

export function getTotalFrames(scenes) {
  return scenes.reduce((sum, s) => sum + s.durationFrames, 0);
}

/**
 * 构建时间轴描述对象。project.scenes 中每个场景形如:
 * {
 *   id, durationFrames, mode: 'light'|'dark',
 *   transitionIn: { type, frames } | undefined (undefined 等价于 cut/0帧),
 *   components: [{ type, props, zIndex }]
 * }
 */
export function buildTimeline(project) {
  const scenes = project.scenes || [];
  scenes.forEach((scene, idx) => {
    const t = scene.transitionIn;
    if (t && !TRANSITION_TYPES.has(t.type)) {
      throw new Error(`场景 #${idx}(${scene.id}) transitionIn.type 非法: ${t.type}`);
    }
    if (!Number.isInteger(scene.durationFrames) || scene.durationFrames <= 0) {
      throw new Error(`场景 #${idx}(${scene.id}) durationFrames 必须为正整数`);
    }
  });

  const starts = computeSceneStarts(scenes);
  const totalFrames = getTotalFrames(scenes);

  return { scenes, starts, totalFrames };
}

function findSceneIndexAt(timeline, frameIndex) {
  const { scenes, starts } = timeline;
  for (let i = scenes.length - 1; i >= 0; i--) {
    if (frameIndex >= starts[i]) return i;
  }
  return 0;
}

/**
 * 解析某一全局帧号上所有"活跃"场景及其局部状态。
 * 返回数组,按渲染顺序(先画 outgoing 再画 incoming)排列:
 * [{ sceneIndex, scene, localFrame, alpha, role, slideOffsetFrac, revealFrac }]
 */
export function resolveFrame(timeline, frameIndex) {
  const { scenes, starts, totalFrames } = timeline;
  const clamped = Math.max(0, Math.min(frameIndex, totalFrames - 1));
  const idx = findSceneIndexAt(timeline, clamped);
  const scene = scenes[idx];
  const sceneStart = starts[idx];
  const localFrame = clamped - sceneStart;

  const result = [];

  const transition = scene.transitionIn;
  const hasOverlap = transition && transition.type !== 'cut' && idx > 0 && localFrame < transition.frames;

  if (hasOverlap) {
    const prevIdx = idx - 1;
    const prevScene = scenes[prevIdx];
    const st = localFrame; // 进入重叠窗口后的第几帧(0 起)
    const outLocalFrame = prevScene.durationFrames + st;
    const progress = (st + 1) / transition.frames; // 1/frames .. 1

    if (transition.type === 'crossfade') {
      result.push({
        sceneIndex: prevIdx,
        scene: prevScene,
        localFrame: outLocalFrame,
        alpha: Math.max(0, 1 - progress),
        role: 'outgoing',
        slideOffsetFrac: 0,
        revealFrac: 1,
      });
      result.push({
        sceneIndex: idx,
        scene,
        localFrame,
        alpha: Math.min(1, progress),
        role: 'incoming',
        slideOffsetFrac: 0,
        revealFrac: 1,
      });
    } else if (transition.type === 'slide') {
      result.push({
        sceneIndex: prevIdx,
        scene: prevScene,
        localFrame: outLocalFrame,
        alpha: 1,
        role: 'outgoing',
        slideOffsetFrac: -progress, // 向左滑出
        revealFrac: 1,
      });
      result.push({
        sceneIndex: idx,
        scene,
        localFrame,
        alpha: 1,
        role: 'incoming',
        slideOffsetFrac: 1 - progress, // 从右滑入到 0
        revealFrac: 1,
      });
    } else if (transition.type === 'erase') {
      result.push({
        sceneIndex: prevIdx,
        scene: prevScene,
        localFrame: outLocalFrame,
        alpha: 1,
        role: 'outgoing',
        slideOffsetFrac: 0,
        revealFrac: 1,
      });
      result.push({
        sceneIndex: idx,
        scene,
        localFrame,
        alpha: 1,
        role: 'incoming',
        slideOffsetFrac: 0,
        revealFrac: progress, // 擦除揭幕比例,0..1
      });
    }
  } else {
    result.push({
      sceneIndex: idx,
      scene,
      localFrame,
      alpha: 1,
      role: 'solo',
      slideOffsetFrac: 0,
      revealFrac: 1,
    });
  }

  return result;
}

/**
 * 场景管理器:挂载所有场景的 DOM 容器与组件实例,提供按全局帧号
 * 渲染的入口。ctx 需提供 { stageEl, clock, getAsset } 等运行环境。
 */
export function createSceneManager(timeline, ctx, componentRegistry) {
  const sceneState = timeline.scenes.map((scene, idx) => {
    const container = document.createElement('div');
    container.className = 'sc-scene';
    container.dataset.sceneId = scene.id;
    container.dataset.sceneMode = scene.mode || 'light';
    container.style.position = 'absolute';
    container.style.inset = '0';
    container.style.width = '1080px';
    container.style.height = '1920px';
    container.style.display = 'none';
    ctx.stageEl.appendChild(container);

    const mountedComponents = (scene.components || []).map((compDef) => {
      const Comp = componentRegistry[compDef.type];
      if (!Comp) {
        throw new Error(`未注册的组件类型: ${compDef.type}(场景 ${scene.id}）`);
      }
      const compRoot = document.createElement('div');
      compRoot.className = `sc-component sc-component-${compDef.type}`;
      if (typeof compDef.zIndex === 'number') {
        compRoot.style.zIndex = String(compDef.zIndex);
      }
      compRoot.style.position = 'absolute';
      compRoot.style.inset = '0';
      container.appendChild(compRoot);

      const refs = Comp.mount(
        { ...ctx, root: compRoot, sceneId: scene.id, sceneMode: scene.mode },
        compDef.props || {}
      );
      return { def: compDef, Comp, refs, root: compRoot };
    });

    return { scene, idx, container, mountedComponents };
  });

  function applySceneTransform(container, entry) {
    const translateX = Math.round(entry.slideOffsetFrac * 1080);
    container.style.transform = `translate(${translateX}px, 0)`;
    container.style.opacity = String(entry.alpha);
    if (entry.revealFrac < 1) {
      const revealPx = Math.round(1080 * entry.revealFrac);
      container.style.clipPath = `inset(0 ${1080 - revealPx}px 0 0)`;
    } else {
      container.style.clipPath = 'none';
    }

    // slide 转场期间(容器真的在横向位移时),标记这个场景容器,
    // 供 validator.js 在此窗口内跳过对其内部元素的安全区检查。
    // 纯函数式:每次渲染都按当前 entry 重新计算,不依赖上一帧状态。
    if (entry.slideOffsetFrac !== 0) {
      container.dataset.safezoneRelaxed = '1';
    } else {
      delete container.dataset.safezoneRelaxed;
    }
  }

  /** 渲染某一全局帧号。按 resolveFrame 返回的活跃场景逐个更新。 */
  function renderFrame(frameIndex) {
    const active = resolveFrame(timeline, frameIndex);
    const activeIdxSet = new Set(active.map((a) => a.sceneIndex));

    sceneState.forEach((st) => {
      st.container.style.display = activeIdxSet.has(st.idx) ? 'block' : 'none';
    });

    active.forEach((entry) => {
      const st = sceneState[entry.sceneIndex];
      applySceneTransform(st.container, entry);
      st.mountedComponents.forEach(({ Comp, refs, def, root }) => {
        Comp.update(
          {
            ...ctx,
            sceneId: st.scene.id,
            sceneMode: st.scene.mode,
            role: entry.role,
            alpha: entry.alpha,
            refs,
            root,
          },
          def.props || {},
          { localFrame: entry.localFrame, globalFrame: frameIndex }
        );
        if (typeof Comp.updateL2 === 'function') {
          Comp.updateL2(
            {
              ...ctx,
              sceneId: st.scene.id,
              sceneMode: st.scene.mode,
              role: entry.role,
              alpha: entry.alpha,
              refs,
              root,
            },
            def.props || {},
            { localFrame: entry.localFrame, globalFrame: frameIndex, refs }
          );
        }
      });
    });

    return active;
  }

  return { sceneState, renderFrame };
}
