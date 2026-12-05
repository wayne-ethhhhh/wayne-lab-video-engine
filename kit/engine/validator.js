// 布局校验器。实现挂到 window 的 validateLayout()。只做两件事:
// 1) 场上"可见且需要受安全区约束"的元素不得越出安全区;
// 2) 文本容器不得发生裁切性溢出(scrollHeight/scrollWidth 不得比
//    client 尺寸大超过 2px —— 设计时应留 16px 余量,这里的 2px 只是
//    误差容限,不是设计目标)。
//
// 约定(组件必须遵守才能被校验到):
//   - 需要做安全区校验的可见元素,加 data-safecheck="1"。
//   - 装饰性全屏背景 / 光效层等不受安全区约束的元素不要加这个属性。
//   - 文本盒子除了 data-safecheck 外,再加 data-safetext="1" 以同时
//     参与溢出检查(标题装饰大字如果 overflow:visible 且有明确
//     height,则不要加 data-safetext,只做位置校验)。
//   - 调试面板本身套在 #debug-panel 内,整体排除在校验之外。
//
// 顶栏豁免(不变):ProgressNav 的 .pn-bar 本来就是全宽黑底,x 跨
// 0..1080,天然"越过"安全区左右边界——这不是坐标算错了,是顶栏
// 设计上就该比安全区更宽。双重防线:ProgressNav.js 不给 .pn-bar
// 挂 data-safecheck,这里再按名单显式豁免 #overlay-progressnav。
//
// 本轮新增(第 2 类修复,转场窗口豁免):slide 转场期间,场景容器
// 整体横向位移可达 ±1080px,容器内贴着槛位边缘的元素此刻的真实
// DOM 坐标可能落在远超安全区、甚至远超整张画布(0..1080)的范围——
// 实测数字到过 1744、1932,说明"放宽到画布边界"这个方案本身在
// 数值上就不够,唯一站得住的办法是在这个窗口内完全跳过安全区检查:
// 这段时间的坐标不是"画错了",是会被 #stage-root 的 overflow:hidden
// 正确裁掉、观众看不到的瞬时状态,检查一个注定被裁切的坐标没有意义。
// engine/timeline.js 在 slideOffsetFrac 非零时给场景容器打标记
// (data-safezone-relaxed="1"),这里读取该标记并跳过安全区检查——
// 但文本溢出检查、字数上限检查不受影响,这两项与位置无关,转场期间
// 同样要查。
// 这与 DemoBadge / HostMascot 的旧坐标问题、以及 TitleLockup /
// NumberSlam 的贴边缩放问题是三类不同性质的修复:前者是坐标本身
// 算错了(已在上一轮改坐标修掉);中者是"内外两层"的结构性修复
// (在组件自身文件里,外层从不参与 transform,天然合规,不需要
// validator 这边做任何事);这里是"转场物理上必然经过画布外",
// 三者都不能用同一种办法处理,也不该混在一起靠放宽整体校验去混过。

import {
  STAGE_WIDTH,
  STAGE_HEIGHT,
  SAFE_RECT,
} from './layout.js';

const TEXT_OVERFLOW_TOLERANCE_PX = 2;

// 显式豁免名单:这些容器允许合法地跨出安全区,不参与安全区校验。
const SAFE_ZONE_EXEMPT_SELECTORS = ['#overlay-progressnav'];

function getStageEl() {
  return document.getElementById('stage-root');
}

/** 把元素的屏幕 rect 换算到 1080x1920 画布坐标系(消除 stage 的缩放/位移) */
function toCanvasRect(el, stageEl) {
  const stageBox = stageEl.getBoundingClientRect();
  const elBox = el.getBoundingClientRect();
  const scaleX = stageBox.width / STAGE_WIDTH;
  const scaleY = stageBox.height / STAGE_HEIGHT;
  return {
    x: (elBox.left - stageBox.left) / scaleX,
    y: (elBox.top - stageBox.top) / scaleY,
    width: elBox.width / scaleX,
    height: elBox.height / scaleY,
  };
}

function isElementVisible(el) {
  const style = window.getComputedStyle(el);
  if (style.display === 'none') return false;
  if (style.visibility === 'hidden') return false;
  const opacity = parseFloat(style.opacity);
  if (!Number.isNaN(opacity) && opacity <= 0) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  return true;
}

function isInsideDebugPanel(el) {
  return !!el.closest('#debug-panel');
}

function isSafeZoneExempt(el) {
  return SAFE_ZONE_EXEMPT_SELECTORS.some((sel) => el.closest(sel));
}

/** 转场窗口豁免:元素所在的场景容器是否被 timeline.js 标记为
 * "正在横向位移中"。标记是 frameIndex 的纯函数,每次渲染都重新
 * 计算,不依赖调用历史。 */
function isInSlideTransitionWindow(el) {
  const sceneEl = el.closest('.sc-scene');
  return !!(sceneEl && sceneEl.dataset.safezoneRelaxed === '1');
}

function describeEl(el) {
  const id = el.id ? `#${el.id}` : '';
  const cls = el.className ? `.${String(el.className).split(/\s+/).join('.')}` : '';
  return `${el.tagName.toLowerCase()}${id}${cls}`;
}

/**
 * 校验安全区:遍历所有 [data-safecheck="1"] 元素,确认其画布坐标系下
 * 的包围盒完全落在 SAFE_RECT 内。显式豁免名单内的元素、以及当前
 * 处于 slide 转场窗口内的元素,直接跳过。
 */
function checkSafeZone(stageEl, errors) {
  const nodes = stageEl.querySelectorAll('[data-safecheck="1"]');
  nodes.forEach((el) => {
    if (isInsideDebugPanel(el)) return;
    if (isSafeZoneExempt(el)) return;
    if (isInSlideTransitionWindow(el)) return;
    if (!isElementVisible(el)) return;
    const rect = toCanvasRect(el, stageEl);
    const left = rect.x;
    const top = rect.y;
    const right = rect.x + rect.width;
    const bottom = rect.y + rect.height;
    const safeRight = SAFE_RECT.x + SAFE_RECT.width;
    const safeBottom = SAFE_RECT.y + SAFE_RECT.height;
    if (left < SAFE_RECT.x - 0.5) {
      errors.push(`${describeEl(el)} 左边界 ${left.toFixed(1)} 越过安全区左界 ${SAFE_RECT.x}`);
    }
    if (top < SAFE_RECT.y - 0.5) {
      errors.push(`${describeEl(el)} 上边界 ${top.toFixed(1)} 越过安全区上界 ${SAFE_RECT.y}`);
    }
    if (right > safeRight + 0.5) {
      errors.push(`${describeEl(el)} 右边界 ${right.toFixed(1)} 越过安全区右界 ${safeRight}`);
    }
    if (bottom > safeBottom + 0.5) {
      errors.push(`${describeEl(el)} 下边界 ${bottom.toFixed(1)} 越过安全区下界 ${safeBottom}`);
    }
  });
}

/**
 * 校验文本溢出:遍历所有 [data-safetext="1"] 元素,确认
 * scrollHeight/scrollWidth 不超过 clientHeight/clientWidth + 容限。
 * 这项检查与位置无关,不受 slide 转场窗口豁免影响。
 */
function checkTextOverflow(stageEl, errors) {
  const nodes = stageEl.querySelectorAll('[data-safetext="1"]');
  nodes.forEach((el) => {
    if (isInsideDebugPanel(el)) return;
    if (!isElementVisible(el)) return;
    const { scrollHeight, clientHeight, scrollWidth, clientWidth } = el;
    if (scrollHeight > clientHeight + TEXT_OVERFLOW_TOLERANCE_PX) {
      errors.push(
        `${describeEl(el)} 文本纵向溢出: scrollHeight=${scrollHeight} > clientHeight=${clientHeight}+${TEXT_OVERFLOW_TOLERANCE_PX}`
      );
    }
    if (scrollWidth > clientWidth + TEXT_OVERFLOW_TOLERANCE_PX) {
      errors.push(
        `${describeEl(el)} 文本横向溢出: scrollWidth=${scrollWidth} > clientWidth=${clientWidth}+${TEXT_OVERFLOW_TOLERANCE_PX}`
      );
    }
  });
}

/**
 * 校验字数上限:遍历所有带 [data-limit-key] 的元素,读取其
 * textContent 长度,与组件 LIMITS 声明的上限比对。这项检查同样与
 * 位置无关,不受 slide 转场窗口豁免影响。
 */
function checkCharLimits(stageEl, errors) {
  const nodes = stageEl.querySelectorAll('[data-limit-key][data-limit-max]');
  nodes.forEach((el) => {
    if (isInsideDebugPanel(el)) return;
    const max = parseInt(el.getAttribute('data-limit-max'), 10);
    if (!Number.isFinite(max)) return;
    const text = (el.textContent || '').trim();
    if (text.length > max) {
      errors.push(
        `${describeEl(el)} 字段 ${el.getAttribute('data-limit-key')} 长度 ${text.length} 超过上限 ${max}`
      );
    }
  });
}

/**
 * 校验当前 DOM 渲染结果。必须在 renderAtFrame(i) 之后调用,
 * 校验的是"当前已经打到某一帧"的画面状态。
 * @returns {{ok: boolean, errors: string[]}}
 */
export function validateLayout() {
  const stageEl = getStageEl();
  const errors = [];
  if (!stageEl) {
    return { ok: false, errors: ['找不到 #stage-root,无法校验'] };
  }
  checkSafeZone(stageEl, errors);
  checkTextOverflow(stageEl, errors);
  checkCharLimits(stageEl, errors);
  return { ok: errors.length === 0, errors };
}

export const SAFE_ZONE = { ...SAFE_RECT };
export const STAGE_SIZE = { width: STAGE_WIDTH, height: STAGE_HEIGHT };
