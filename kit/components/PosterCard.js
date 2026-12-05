// 纯矢量海报卡。圆、矩形、渐变、花束或几何主体拼出一张节日海报,
// 禁止使用位图素材。variant 至少 3 种配色;可留顶部标题空位横条;
// 价格条可显示正确价或乱码价。实现 getMediaSlot/getPriceBarRect。
//
// 本轮根因修复(第 3 类,"点在动但幅度不够"同一根因的另一半):
// 上一轮只给 FourGrid 的已填格补了前景拍点脈冲,但没意识到
// PosterCard 是同一类问题——它是不透明实心卡片,铺在主舞台大半
// 面积上,会把它底下的 BeatPulseField 点阵完全遮住。实测里最弱的
// 两段静止窗口(f250-401、f531-753)都落在 PosterCard 占主舞台的
// 场景内,不是巧合。
// 修法与 FourGrid 同一个原则(同一根因的完整闭环,不是新机制):
// 在前景(花束 + 价格条)上补一层持续的拍点驱动微动。这里同样不用
// ctx.clock.getBeatPulse() 的触发-衰减曲线——理由与 BeatPulseField
// 换曲线的理由完全一致:海报占的面积很大,如果微动只在每拍头几帧
// 有感知变化,后面十几帧又会退回几乎静止,治不了同一个问题。所以
// 这里直接复用与 BeatPulseField 相同的连续正弦调制公式(不经由
// engine/clock.js,本轮未改动该文件;在组件内部直接用 ctx.clock 的
// framesPerBeat/offsetFrames 算拍内相位)。
//   - 花束(svg 整体)按正弦摆幅做很小的缩放(1±3%),通过 CSS
//     transform:scale 实现(只用二维 scale,不含位移,不写
//     translate3d)。
//   - 价格条背底色按正弥调制在"原色"与"原色提亮"之间插值——不是
//     CSS filter(全片禁用),是每帧直接计算并赋值的 rgba() 背景色,
//     属于确定性的逐帧样式赋值,不是过渡动画。
// 这两处加起来覆盖的像素面积(花束约占 art 区域 72%、价格条本身
// 544×56)比 FourGrid 一个图标大得多,理论上更容易够量,但同样未经
// 实际渲染验证,如实标注。

import { mountRect, POSTER_SLOT } from '../engine/layout.js';
import { sinePulse, lighten } from '../engine/pulse.js';

const LIMITS = {
  titleSlotText: 10,
  priceText: 10,
};

const VARIANTS = {
  festive: { bgFrom: '#F6F4EE', bgTo: '#EDE9E3', accent: '#DE413B', bloom: '#E58373' },
  spring: { bgFrom: '#FAF9FD', bgTo: '#F6F4EE', accent: '#67D09F', bloom: '#836DD0' },
  dusk: { bgFrom: '#1E1420', bgTo: '#090A0F', accent: '#5B7CFA', bloom: '#E58BB8' },
};

function buildBouquetSvg(svg, colors) {
  const svgNS = 'http://www.w3.org/2000/svg';

  // 整个花束包进一个 <g>,这样前景拍点脈冲可以只对这一个节点做
  // scale 变换,不需要逐个子元素去改。
  const bouquetGroup = document.createElementNS(svgNS, 'g');
  bouquetGroup.classList.add('pc-bouquet-group');
  bouquetGroup.setAttribute('transform-origin', '150px 220px');

  const stemsGroup = document.createElementNS(svgNS, 'g');
  [-18, 0, 18].forEach((dx) => {
    const stem = document.createElementNS(svgNS, 'line');
    stem.setAttribute('x1', String(150 + dx));
    stem.setAttribute('y1', '220');
    stem.setAttribute('x2', '150');
    stem.setAttribute('y2', '320');
    stem.setAttribute('stroke', 'rgba(103,208,159,0.9)');
    stem.setAttribute('stroke-width', '6');
    stem.setAttribute('stroke-linecap', 'round');
    stemsGroup.appendChild(stem);
  });
  bouquetGroup.appendChild(stemsGroup);

  const blooms = [
    { cx: 118, cy: 190, r: 34, color: colors.bloom },
    { cx: 150, cy: 160, r: 40, color: colors.accent },
    { cx: 184, cy: 196, r: 32, color: colors.bloom },
  ];
  blooms.forEach((b) => {
    const circle = document.createElementNS(svgNS, 'circle');
    circle.setAttribute('cx', String(b.cx));
    circle.setAttribute('cy', String(b.cy));
    circle.setAttribute('r', String(b.r));
    circle.setAttribute('fill', b.color);
    bouquetGroup.appendChild(circle);

    const core = document.createElementNS(svgNS, 'circle');
    core.setAttribute('cx', String(b.cx));
    core.setAttribute('cy', String(b.cy));
    core.setAttribute('r', String(b.r * 0.35));
    core.setAttribute('fill', 'rgba(255,255,255,0.75)');
    bouquetGroup.appendChild(core);
  });

  svg.appendChild(bouquetGroup);
  return bouquetGroup;
}

function buildDom(root) {
  const wrap = document.createElement('div');
  wrap.className = 'pc-wrap';
  wrap.setAttribute('data-safecheck', '1');

  const card = document.createElement('div');
  card.className = 'pc-card';
  wrap.appendChild(card);

  const titleSlot = document.createElement('div');
  titleSlot.className = 'pc-title-slot';
  titleSlot.setAttribute('data-limit-key', 'titleSlotText');
  titleSlot.setAttribute('data-limit-max', String(LIMITS.titleSlotText));
  card.appendChild(titleSlot);

  const art = document.createElement('div');
  art.className = 'pc-art';
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 300 360');
  svg.classList.add('pc-art-svg');
  art.appendChild(svg);
  card.appendChild(art);

  const priceBar = document.createElement('div');
  priceBar.className = 'pc-price-bar';
  const priceText = document.createElement('div');
  priceText.className = 'pc-price-text';
  priceText.setAttribute('data-limit-key', 'priceText');
  priceText.setAttribute('data-limit-max', String(LIMITS.priceText));
  priceBar.appendChild(priceText);
  card.appendChild(priceBar);

  root.appendChild(wrap);
  return { wrap, card, titleSlot, art, svg, bouquetGroup: null, priceBar, priceText };
}

function applyVariant(refs, variantKey) {
  const v = VARIANTS[variantKey] || VARIANTS.festive;
  refs.card.style.background = `linear-gradient(160deg, ${v.bgFrom}, ${v.bgTo})`;
  refs.priceBar.style.background = v.accent;
  refs.svg.innerHTML = '';
  refs.bouquetGroup = buildBouquetSvg(refs.svg, v);
  refs._accentHex = v.accent;
}

function validate(props) {
  const errors = [];
  if (props.variant && !VARIANTS[props.variant]) {
    errors.push(`PosterCard.variant 非法: ${props.variant}`);
  }
  if (props.titleSlotText && props.titleSlotText.length > LIMITS.titleSlotText) {
    errors.push(`PosterCard.titleSlotText 超过 ${LIMITS.titleSlotText} 字`);
  }
  if (props.priceText && props.priceText.length > LIMITS.priceText) {
    errors.push(`PosterCard.priceText 超过 ${LIMITS.priceText} 字`);
  }
  return { ok: errors.length === 0, errors };
}

function mount(ctx, props) {
  const refs = buildDom(ctx.root);
  mountRect(refs.wrap, POSTER_SLOT, props.rect);

  applyVariant(refs, props.variant);
  refs.titleSlot.textContent = props.titleSlotText || '';
  refs.priceText.textContent = props.priceText || '';
  refs._enterFrom = props.enterLocalFrame ?? 0;
  refs._enterDur = Math.max(1, props.enterDurationFrames ?? 1);
  refs._lastVariant = props.variant;
  refs._framesPerBeat = ctx.clock ? ctx.clock.framesPerBeat : 16;
  refs._offsetFrames = ctx.clock ? ctx.clock.offsetFrames : 0;
  return refs;
}

function update(ctx, props, state) {
  const refs = ctx.refs;
  if (!refs) return;
  const localFrame = state.localFrame;

  if (props.variant !== refs._lastVariant) {
    applyVariant(refs, props.variant);
    refs._lastVariant = props.variant;
  }
  refs.titleSlot.textContent = props.titleSlotText || '';
  refs.priceText.textContent = props.priceText || '';
  refs.priceBar.classList.toggle('pc-price-garbled', !!props.priceGarbled);
  refs.priceBar.style.opacity = props.priceTextHidden ? '0' : '1';

  const t = Math.min(1, Math.max(0, (localFrame - refs._enterFrom) / refs._enterDur));
  const visible = localFrame >= refs._enterFrom;
  refs.wrap.style.opacity = visible ? '1' : '0';
  const eased = 1 - Math.pow(1 - t, 3);
  // 入场仍用二维 translate/scale,不写 translate3d。
  refs.wrap.style.transform = `translate(0, ${Math.round((1 - eased) * 30)}px) scale(${(0.94 + eased * 0.06).toFixed(3)})`;

  // 前景拍点脈冲:只在入场完成后才开始动,避免和入场的 ease 曲线叠加
  // 出奇怪的双重缩放感。
  if (visible && t >= 1 && refs.bouquetGroup) {
    const pulse = sinePulse(state.globalFrame, refs._offsetFrames, refs._framesPerBeat);
    const bouquetScale = 1 + 0.03 * (pulse - 0.5) * 2; // 1±3%,二维 scale
    refs.bouquetGroup.style.transform = `scale(${bouquetScale.toFixed(4)})`;
    refs.bouquetGroup.style.transformOrigin = '150px 220px';

    if (!props.priceTextHidden && refs._accentHex) {
      const liftAmount = 0.10 * pulse; // 最多提亮 10%,幅度克制,避免看起来像闪烁
      refs.priceBar.style.background = lighten(refs._accentHex, liftAmount);
    }
  } else if (refs.bouquetGroup) {
    refs.bouquetGroup.style.transform = 'scale(1)';
  }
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

function getPriceBarRect(refs) {
  if (!refs || !refs.priceBar) return { visible: false, x: 0, y: 0, width: 0, height: 0 };
  const stageRootEl = document.getElementById('stage-root');
  if (!stageRootEl) return { visible: false, x: 0, y: 0, width: 0, height: 0 };

  const stageBox = stageRootEl.getBoundingClientRect();
  const barBox = refs.priceBar.getBoundingClientRect();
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

export default {
  name: 'PosterCard',
  LIMITS,
  validate,
  mount,
  update,
  getMediaSlot,
  getPriceBarRect,
};
