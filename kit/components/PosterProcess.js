// 同一海报槽内按版本重绘花束，价格栏由 StrikeRewrite 使用。
import { mountRect, POSTER_SLOT } from '../engine/layout.js';
import { clamp01 } from '../engine/easing.js';
import { sinePulse } from '../engine/pulse.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const LIMITS = { titleSlotText: 10, stageLabel: 6 };
const LAYOUTS = ['triple-stem', 'round-cluster', 'tall-spray'];

const PALETTES = [
  {
    bgFrom: 'var(--cart-light-bg-warm-1)', bgTo: 'var(--cart-light-bg-warm-2)',
    stem: 'var(--cart-mint)', bloom: 'var(--cart-coral)', accent: 'var(--cart-red)',
    core: 'var(--cart-light-bg-paper)',
  },
  {
    bgFrom: 'var(--cart-light-bg-paper)', bgTo: 'var(--cart-box-mint)',
    stem: 'var(--cart-mint)', bloom: 'var(--cart-box-lavender)', accent: 'var(--cart-purple)',
    core: 'var(--cart-box-sand)',
  },
  {
    bgFrom: 'var(--cart-light-bg-paper)', bgTo: 'var(--cart-box-sky)',
    stem: 'var(--cart-blue)', bloom: 'var(--cart-box-pink)', accent: 'var(--cart-coral)',
    core: 'var(--cart-light-bg-warm-1)',
  },
];

function shape(group, tag, attrs) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
  group.appendChild(el);
}

function stem(group, x1, y1, x2, y2, color, width = 6) {
  shape(group, 'line', { x1, y1, x2, y2, stroke: color, 'stroke-width': width, 'stroke-linecap': 'round' });
}

function bloom(group, cx, cy, r, color, core) {
  shape(group, 'circle', { cx, cy, r, fill: color });
  shape(group, 'circle', { cx, cy, r: r * 0.34, fill: core });
}

function drawTripleStem(group, colors) {
  const heads = [[82, 158, 32], [150, 92, 41], [216, 144, 35]];
  for (const [x, y] of heads) stem(group, 150, 316, x, y, colors.stem);
  shape(group, 'path', { d: 'M150 270 Q102 271 92 225 Q132 226 150 270Z', fill: colors.stem });
  shape(group, 'path', { d: 'M150 252 Q164 210 204 207 Q192 249 150 252Z', fill: colors.stem });
  heads.forEach(([x, y, r], i) => bloom(group, x, y, r, i === 1 ? colors.accent : colors.bloom, colors.core));
}

function drawRoundCluster(group, colors) {
  // 八朵紧挨的圆花围住中心，花冠下只露一小段收紧的花茎。
  stem(group, 105, 175, 150, 296, colors.stem);
  stem(group, 195, 175, 150, 296, colors.stem);
  stem(group, 150, 166, 150, 307, colors.stem, 8);
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    const x = 150 + 61 * Math.cos(angle);
    const y = 146 + 61 * Math.sin(angle);
    bloom(group, x, y, 29, colors.bloom, colors.core);
  }
  bloom(group, 150, 146, 43, colors.accent, colors.core);
}

function drawTallSpray(group, colors) {
  // 从左下向右上抽一根长枝，小花分布在长短错落的侧枝尖上。
  stem(group, 78, 320, 212, 52, colors.stem);
  bloom(group, 212, 52, 19, colors.accent, colors.core);
  const sprigs = [
    { baseX: 102, baseY: 272, x: 62, y: 201, r: 14 },
    { baseX: 117, baseY: 242, x: 192, y: 216, r: 16 },
    { baseX: 139, baseY: 198, x: 110, y: 128, r: 13 },
    { baseX: 155, baseY: 166, x: 229, y: 136, r: 15 },
    { baseX: 179, baseY: 118, x: 158, y: 65, r: 11 },
    { baseX: 192, baseY: 92, x: 239, y: 69, r: 10 },
  ];
  sprigs.forEach((p) => {
    const sprig = document.createElementNS(SVG_NS, 'line');
    sprig.setAttribute('x1', String(p.baseX));
    sprig.setAttribute('y1', String(p.baseY));
    sprig.setAttribute('x2', String(p.x));
    sprig.setAttribute('y2', String(p.y));
    sprig.setAttribute('stroke', colors.stem);
    sprig.setAttribute('stroke-linecap', 'round');
    sprig.setAttribute('stroke-width', '4');
    group.appendChild(sprig);

    const sprigBloom = document.createElementNS(SVG_NS, 'circle');
    sprigBloom.setAttribute('cx', String(p.x));
    sprigBloom.setAttribute('cy', String(p.y));
    sprigBloom.setAttribute('r', String(p.r));
    sprigBloom.setAttribute('fill', colors.bloom);
    group.appendChild(sprigBloom);
  });
}

const LAYOUT_DRAWERS = {
  'triple-stem': drawTripleStem,
  'round-cluster': drawRoundCluster,
  'tall-spray': drawTallSpray,
};

function buildDom(root) {
  const wrap = document.createElement('div');
  wrap.className = 'pp-wrap';
  wrap.setAttribute('data-safecheck', '1'); // 外层:永不变换,边界=槛位边界

  const card = document.createElement('div');
  card.className = 'pp-card'; // 内层:真正做 translate+scale 的节点
  wrap.appendChild(card);

  const stageLabel = document.createElement('div');
  stageLabel.className = 'pp-stage-label';
  stageLabel.setAttribute('data-limit-key', 'stageLabel');
  stageLabel.setAttribute('data-limit-max', String(LIMITS.stageLabel));
  card.appendChild(stageLabel);

  const titleSlot = document.createElement('div');
  titleSlot.className = 'pp-title-slot';
  titleSlot.setAttribute('data-limit-key', 'titleSlotText');
  titleSlot.setAttribute('data-limit-max', String(LIMITS.titleSlotText));
  card.appendChild(titleSlot);

  const art = document.createElement('div');
  art.className = 'pp-art';
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 300 360');
  svg.classList.add('pp-art-svg');
  art.appendChild(svg);
  card.appendChild(art);

  const priceSlotHost = document.createElement('div');
  priceSlotHost.className = 'pp-price-slot-host';
  card.appendChild(priceSlotHost);

  root.appendChild(wrap);
  return { wrap, card, stageLabel, titleSlot, art, svg, bouquetGroup: null, priceSlotHost };
}

function applyVersion(refs, versionIdx) {
  const palette = PALETTES[versionIdx % PALETTES.length];
  const layoutKey = LAYOUTS[versionIdx % LAYOUTS.length];
  refs.card.style.background = `linear-gradient(160deg, ${palette.bgFrom}, ${palette.bgTo})`;
  refs.svg.innerHTML = '';
  const group = document.createElementNS(SVG_NS, 'g');
  group.classList.add('pp-bouquet-group');
  const drawer = LAYOUT_DRAWERS[layoutKey] || drawTripleStem;
  drawer(group, palette);
  refs.svg.appendChild(group);
  refs.bouquetGroup = group;
  refs._accentHex = palette.accent;
}

function validate(props) {
  const errors = [];
  const versions = props.versions || [];
  if (versions.length < 2 || versions.length > 4) {
    errors.push(`PosterProcess.versions 版本数必须在 2-4 之间,当前 ${versions.length}`);
  }
  versions.forEach((v, idx) => {
    if (v.titleSlotText && v.titleSlotText.length > LIMITS.titleSlotText) {
      errors.push(`PosterProcess.versions[${idx}].titleSlotText 超过 ${LIMITS.titleSlotText} 字`);
    }
    if (v.stageLabel && v.stageLabel.length > LIMITS.stageLabel) {
      errors.push(`PosterProcess.versions[${idx}].stageLabel 超过 ${LIMITS.stageLabel} 字`);
    }
    if (!Number.isFinite(v.showAtLocalFrame)) {
      errors.push(`PosterProcess.versions[${idx}].showAtLocalFrame 必须是数字`);
    }
  });
  return { ok: errors.length === 0, errors };
}

function mount(ctx, props) {
  const refs = buildDom(ctx.root);
  mountRect(refs.wrap, POSTER_SLOT, props.rect);

  refs._versions = props.versions || [];
  refs._currentIdx = -1;
  refs._enterFrom = props.enterLocalFrame ?? 0;
  refs._enterDur = Math.max(1, props.enterDurationFrames ?? 1);
  refs._framesPerBeat = ctx.clock ? ctx.clock.framesPerBeat : 16;
  refs._offsetFrames = ctx.clock ? ctx.clock.offsetFrames : 0;

  return refs;
}

function update(ctx, props, state) {
  const refs = ctx.refs;
  if (!refs) return;
  const localFrame = state.localFrame;

  // 外层只控制整体可见性,从不参与 transform。
  const t = clamp01((localFrame - refs._enterFrom) / refs._enterDur);
  const visible = localFrame >= refs._enterFrom;
  refs.wrap.style.opacity = visible ? '1' : '0';

  // 选出当前应显示的版本:取 showAtLocalFrame <= localFrame 里最新的那个。
  let activeIdx = -1;
  refs._versions.forEach((v, idx) => {
    if (localFrame >= v.showAtLocalFrame) activeIdx = idx;
  });
  if (activeIdx < 0) activeIdx = 0;

  const version = refs._versions[activeIdx] || {};

  if (activeIdx !== refs._currentIdx) {
    applyVersion(refs, activeIdx);
    refs._currentIdx = activeIdx;
  }

  refs.stageLabel.textContent = version.stageLabel || '';
  refs.titleSlot.textContent = version.titleSlotText || '';

  const eased = 1 - Math.pow(1 - t, 3);
  // 入场仍用二维 translate/scale,不写 translate3d。内层 card 做
  // transform,外层 wrap 的矩形不受影响,安全区校验必然通过。
  refs.card.style.transform = `translate(0, ${Math.round((1 - eased) * 30)}px) scale(${(0.94 + eased * 0.06).toFixed(3)})`;

  // 前景拍点脈冲:花束会完全遮住底下的 BeatPulseField 点阵,补法与
  // PosterCard 一致(同一根因、同一公式)。只在入场完成后才开始动。
  if (visible && t >= 1 && refs.bouquetGroup) {
    const pulse = sinePulse(state.globalFrame, refs._offsetFrames, refs._framesPerBeat);
    const bouquetScale = 1 + 0.03 * (pulse - 0.5) * 2; // 1±3%,二维 scale
    refs.bouquetGroup.style.transform = `scale(${bouquetScale.toFixed(4)})`;
    refs.bouquetGroup.style.transformOrigin = '150px 220px';
  } else if (refs.bouquetGroup) {
    refs.bouquetGroup.style.transform = 'scale(1)';
  }
}

/**
 * 回传价格槛位,与 PosterCard.getPriceBarRect 同样的协议——下游的
 * StrikeRewrite(mode:"inline")直接读这个方法算出的坐标,贴在同一块
 * 地方自己改写,不另叠一张卡。price slot 的几何(内边距/高度)与
 * PosterCard 保持一致的比例关系,便于两个组件在不同集里呈现一致的
 * 价格条尺寸感。
 */
function getPriceBarRect(refs) {
  if (!refs || !refs.priceSlotHost) return { visible: false, x: 0, y: 0, width: 0, height: 0 };
  const stageRootEl = document.getElementById('stage-root');
  if (!stageRootEl) return { visible: false, x: 0, y: 0, width: 0, height: 0 };

  const stageBox = stageRootEl.getBoundingClientRect();
  const barBox = refs.priceSlotHost.getBoundingClientRect();
  const scale = stageBox.width / 1080 || 1;

  if (barBox.width <= 0) return { visible: false, x: 0, y: 0, width: 0, height: 0 };

  return {
    visible: true,
    x: (barBox.left - stageBox.left) / scale,
    y: (barBox.top - stageBox.top) / scale,
    width: barBox.width / scale,
    height: barBox.height / scale,
  };
}

function getMediaSlot(refs) {
  if (!refs || !refs.card) return { visible: false, x: 0, y: 0, width: 0, height: 0, borderRadius: 0, assetPath: null };
  const stageRootEl = document.getElementById('stage-root');
  if (!stageRootEl) return { visible: false, x: 0, y: 0, width: 0, height: 0, borderRadius: 0, assetPath: null };

  const stageBox = stageRootEl.getBoundingClientRect();
  const cardBox = refs.card.getBoundingClientRect();
  const scale = stageBox.width / 1080 || 1;

  const opacity = parseFloat(getComputedStyle(refs.wrap).opacity || '1');
  if (opacity <= 0.01 || cardBox.width <= 0) {
    return { visible: false, x: 0, y: 0, width: 0, height: 0, borderRadius: 0, assetPath: null };
  }

  return {
    visible: true,
    x: (cardBox.left - stageBox.left) / scale,
    y: (cardBox.top - stageBox.top) / scale,
    width: cardBox.width / scale,
    height: cardBox.height / scale,
    borderRadius: 32,
    assetPath: null,
  };
}

export default {
  name: 'PosterProcess',
  LIMITS,
  validate,
  mount,
  update,
  getMediaSlot,
  getPriceBarRect,
};

