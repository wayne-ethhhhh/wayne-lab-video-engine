// 布局唯一真相来源。安全区、视觉轴心、顶栏/主舞台/字幕三段式划分、
// 以及给常驻覆盖层(DemoBadge、HostMascot)和若干跨场景复用槛位
// (PosterCard 价格条等)的默认坐标,全部只在这一个文件里写一次。
//
// 画布与安全区(与 index.html 注释、engine/validator.js 保持一致):
//   画布 1080x1920。安全区 x 60..920、y 160..1500。
//   视觉轴心 x=490(安全区左右中点,不是画布中点 540)。
//   顶栏 y 160..208(全宽,刻意不受安全区约束)。
//   主舞台 y 230..1300(x 与安全区一致 60..920)。
//   字幕带 y 1320..1490(留在安全区下界 1500 之上)。
//
// 本轮修复(第 1 类"标题槛太矮,英文副标被挤成 11px"):
//   SLOT_TITLE_UPPER / SLOT_TITLE_CENTER 原高度 150/220,不足以同时
//   容纳 72px 主标题图版 + 14px 间距 + 26px/行高1.3 的英文副标
//   (需要约 72px图版(含内边距约100-120)+14+36≈170,再加下面新增的
//   缩放安全余量两侧各一份)。这里把两者都调到 240,并相应下移
//   SLOT_CONTENT_BELOW_TITLE 的起始位置,保持与标题槛不重叠。
//   真正防止"再被 flex 挤扁"的那部分修复(flex-shrink:0)在
//   components/TitleLockup.js 里,不在本文件——本文件只负责给够
//   空间,组件自己负责别把拿到的空间让给兄弟节点抢走。
//
// 本轮修复(第 2 类"贴边缩放把安全区撑破"):
//   新增 OVERSHOOT_SCALE_MARGIN_PX / IMPACT_SCALE_MARGIN_PX 两个
//   安全余量常量,以及 applyInnerInset() 辅助函数。用法:组件的外层
//   节点(挂 data-safecheck,钉死在槛位坐标,永远不参与 transform)
//   用 mountRect() 定位;组件内部真正会被缩放/位移的内容,放进一个
//   内层节点,用 applyInnerInset() 相对外层内缩一段安全余量——只要
//   内缩量 ≥ 该组件已知的最大缩放会产生的溢出量,内层无论怎么变换,
//   物理像素都不会超出外层边界,因而也不会超出安全区。这是结构性
//   保证,不是"调一个够小的系数侥幸不越界"。
//   两个余量的推导(按组件实测的最大缩放倍数反推,不是拍脑袋):
//     OVERSHOOT_SCALE_MARGIN_PX:入场过冲用的是 overshootScale,
//       峭度最高约 1.06(6%)。在 860 宽的槛位上,缩放围绕中心对称
//       膨胀,单边溢出量 = (0.06 × 860) / 2 ≈ 25.8px,取整并留一点
//       余量定为 28。
//     IMPACT_SCALE_MARGIN_PX:NumberSlam 命中冲击缩放公式是
//       1 + 0.18 × expoDecay(...),峰值 1.18(18%)。在它的槛位
//       (SLOT_NUMBERSLAM_BAND,860×460)上,水平单边溢出量 =
//       (0.18 × 860) / 2 ≈ 77.4px,垂直单边 = (0.18 × 460) / 2 ≈
//       41.4px,取两者较大值并留余量定为 84——这个数字直接对应实测
//       报告里 f510 左边界 −17.4/右边界 997.4 这组数据(60−77.4≈
//       −17.4,920+77.4≈997.4,完全对得上,说明诊断和修法是同一套
//       账)。

export const STAGE_WIDTH = 1080;
export const STAGE_HEIGHT = 1920;

export const SAFE_RECT = { x: 60, y: 160, width: 860, height: 1340 }; // x60..920, y160..1500
export const AXIS_X = 490; // 60 + 860/2,不是画布中点 540

export const TOPBAR_RECT = { left: 0, top: 160, width: 1080, height: 48 }; // y160..208,全宽

export const MAIN_STAGE_RECT = { left: 60, top: 230, width: 860, height: 1070 }; // y230..1300

export const CAPTION_RECT = { left: 60, top: 1320, width: 860, height: 170 }; // y1320..1490

// ---------- 主舞台内的常用内容槛位 ----------

/** 顶部标题区:标题 + 英文副标在上,其余内容在下(ask 场景)。
 * 高度 240(原 150 不足,见文件头说明),底边 = 240+240 = 480。 */
export const SLOT_TITLE_UPPER = { left: 60, top: 240, width: 860, height: 240 };

/** 居中独白标题(judgment / ending):同样要容纳英文副标,高度与
 * SLOT_TITLE_UPPER 保持一致的推导(240),顶部位置不变。 */
export const SLOT_TITLE_CENTER = { left: 60, top: 560, width: 860, height: 240 };

/** 标题下方的内容区(ShelfGrid 用,配合 SLOT_TITLE_UPPER)。
 * 起始位置因标题槛加高而下移(240+240+20间隙=500),底边保持原来
 * 的 1040 不变,高度相应从 620 收窄为 540——仍远超 ShelfGrid 2×4
 * 网格实际需要的空间。 */
export const SLOT_CONTENT_BELOW_TITLE = { left: 60, top: 500, width: 860, height: 540 };

/** 没有标题、独占主舞台的内容区(ChatCard 用)。 */
export const SLOT_CONTENT_FULL = { left: 60, top: 300, width: 860, height: 820 };

/** 上下两段式的上半区(PosterCard 用,配合 SLOT_LOWER_BAND)。 */
export const SLOT_UPPER_HALF = { left: 60, top: 260, width: 860, height: 760 };

/** 上下两段式的下半条(CalendarStrip 用)。 */
export const SLOT_LOWER_BAND = { left: 60, top: 1060, width: 860, height: 120 };

/** 蓄力阶段的价签条(PriceTagPair 用,配合 SLOT_NUMBERSLAM_BAND)。 */
export const SLOT_PRICETAG_BAND = { left: 60, top: 260, width: 860, height: 220 };

/** 砸字揭晓区(NumberSlam 用)。 */
export const SLOT_NUMBERSLAM_BAND = { left: 60, top: 560, width: 860, height: 460 };

/** 四格清单整体区域(FourGrid 用)。 */
export const SLOT_FOURGRID = { left: 60, top: 320, width: 860, height: 840 };

/**
 * 独立展示的海报槛位,居中在视觉轴心 x=490(190 + 600/2 = 490)。
 */
export const POSTER_SLOT = { left: 190, top: 260, width: 600, height: 720 };

/**
 * 海报内部价格条相对画布的精确坐标,由 PosterCard.css 的内部几何
 * 结合 POSTER_SLOT 推算得出。
 *   left   = POSTER_SLOT.left + 28
 *   top    = POSTER_SLOT.top + POSTER_SLOT.height - 32 - 56
 *   width  = POSTER_SLOT.width - 28*2
 *   height = 56
 */
export const POSTER_PRICE_BAR_SLOT = {
  left: POSTER_SLOT.left + 28,
  top: POSTER_SLOT.top + POSTER_SLOT.height - 32 - 56,
  width: POSTER_SLOT.width - 28 * 2,
  height: 56,
};

// ---------- 常驻覆盖层默认坐标 ----------

export const DEMO_BADGE_RECT = { left: 712, top: 1242, width: 208, height: 44 }; // 右边界920,下边界1286
export const MASCOT_RECT_RIGHT = { left: 792, top: 1098, width: 128, height: 128 }; // 右边界920,下边界1226
export const MASCOT_RECT_LEFT = { left: 60, top: 1098, width: 128, height: 128 }; // 左边界60,下边界1226

// ---------- 缩放安全余量(第 2 类修复) ----------

/** 常规入场过冲(overshootScale,峭度约 1.03-1.06)的单边安全余量。 */
export const OVERSHOOT_SCALE_MARGIN_PX = 28;

/** NumberSlam 命中冲击缩放(峰值 1.18)的单边安全余量。 */
export const IMPACT_SCALE_MARGIN_PX = 84;

// ---------- 辅助函数 ----------

/** 把 rect 的四个数值字段四舍五入成整数像素,避免亚像素坐标。 */
export function roundRect(rect) {
  return {
    left: Math.round(rect.left),
    top: Math.round(rect.top),
    width: rect.width != null ? Math.round(rect.width) : undefined,
    height: rect.height != null ? Math.round(rect.height) : undefined,
  };
}

/**
 * 用 overrideRect 的字段覆盖 defaultRect 的对应字段(逐字段覆盖,
 * 不是整体替换),再统一取整。overrideRect 为空时直接返回
 * defaultRect 的取整结果。
 */
export function resolveRect(defaultRect, overrideRect) {
  if (!overrideRect) return roundRect(defaultRect);
  return roundRect({
    left: overrideRect.left ?? defaultRect.left,
    top: overrideRect.top ?? defaultRect.top,
    width: overrideRect.width ?? defaultRect.width,
    height: overrideRect.height ?? defaultRect.height,
  });
}

/** 把一个已取整的 rect 以 absolute 定位写进元素的 inline style。 */
export function applyRect(el, rect) {
  el.style.position = 'absolute';
  el.style.left = `${rect.left}px`;
  el.style.top = `${rect.top}px`;
  if (rect.width != null) el.style.width = `${rect.width}px`;
  if (rect.height != null) el.style.height = `${rect.height}px`;
}

/**
 * 组件 mount() 里定位自己的外层(永不参与 transform、挂
 * data-safecheck 的那个)节点时统一调用:
 *   const outerRect = mountRect(refs.wrap, DEFAULT_RECT, props.rect)
 * 返回最终取整后的 rect,供需要知道自己槛位尺寸的组件(比如下面的
 * applyInnerInset)使用。
 */
export function mountRect(el, defaultRect, overrideRect) {
  const rect = resolveRect(defaultRect, overrideRect);
  applyRect(el, rect);
  return rect;
}

/**
 * 在外层槛位内部建立一个相对内缩 marginPx 的内层矩形,真正的
 * transform(位移/缩放)只作用在这个内层节点上。外层节点保持
 * mountRect() 给的绝对坐标、永不变换,是唯一挂 data-safecheck 的
 * 节点——因为外层坐标本身就在安全区内(槛位常量保证),所以外层
 * 对安全区校验永远合规;内层相对外层内缩了至少等于组件自身最大
 * 缩放会产生的溢出量,所以内层即使被放大/位移,物理像素也不会
 * 超出外层边界,从而也不会超出安全区——这是靠几何关系保证的,
 * 不需要在 validateLayout() 里对内层单独做检查。
 *
 * @param {HTMLElement} innerEl 内层容器(组件内部实际做 transform 的节点)
 * @param {number} marginPx 单边内缩量(用上面两个 MARGIN 常量之一)
 * @param {{width:number, height:number}} outerRect mountRect() 返回的外层 rect
 */
export function applyInnerInset(innerEl, marginPx, outerRect) {
  innerEl.style.position = 'absolute';
  innerEl.style.left = `${marginPx}px`;
  innerEl.style.top = `${marginPx}px`;
  innerEl.style.width = `${Math.max(0, outerRect.width - marginPx * 2)}px`;
  innerEl.style.height = `${Math.max(0, outerRect.height - marginPx * 2)}px`;
}
