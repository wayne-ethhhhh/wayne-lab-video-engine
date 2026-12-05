// 横向日历条。可高亮"今天 / 明天 / 第 N 天"用于倒计时或预约日。
// 日期与高亮状态都来自 props,不写死节日名以外的文字。
//
// 本轮根因修复(第 3 类,与 PosterCard 同一根因的第三处闭环):
// 高亮格(.cs-cell-highlight)是不透明实心色块,同样会遮住它底下的
// BeatPulseField 点阵。CalendarStrip 槛位(SLOT_LOWER_BAND)面积比
// PosterCard 小,单独看不是最弱的那两段静止窗口的主因,但它经常和
// PosterCard 同场出现(see-on-site 场景),两者叠加遮挡的面积更大,
// 不补这一处,PosterCard 那边补的脈冲也会被"同场另一块没补的遮挡"
// 拖累总积分。补法与 PosterCard 一致:同一条连续正弦调制公式,只
// 作用在高亮格上(非高亮格本来就是半透明背景 rgba(255,255,255,0.7),
// 没有完全遮住底层,不需要补)。
//   - 高亮格背景色在"原蓝色"与"原蓝色提亮"之间按正弦插值,直接
//     计算 rgba() 赋值,不用 CSS filter/transition。
//   - 不额外加缩放,因为高亮格本身贴着其他日期格排列,缩放容易
//     挤到邻格产生视觉跳动;只用背景色調制已经能贡献面积足够大的
//     逐帧像素差(高亮格本身尺寸不小,背景色每帧变化覆盖它的全部
//     像素,单位面积的 δ 贡献效率比"缩放一个小图标"更高)。
// 同样未经实际渲染验证,如实标注。

import { mountRect, SLOT_LOWER_BAND } from '../engine/layout.js';
import { sinePulse, lighten } from '../engine/pulse.js';

const LIMITS = {
  dayLabel: 4,
  highlightCaption: 8,
};

const HIGHLIGHT_BASE_HEX = '#2359D2'; // 对应 --cart-blue,写成常量以便做颜色插值运算

function buildDayCell(dayInfo, idx) {
  const cell = document.createElement('div');
  cell.className = 'cs-cell';
  cell.setAttribute('data-cs-idx', String(idx));

  const dateNum = document.createElement('div');
  dateNum.className = 'cs-date-num';
  dateNum.textContent = dayInfo.dateNum != null ? String(dayInfo.dateNum) : '';
  cell.appendChild(dateNum);

  const dayLabel = document.createElement('div');
  dayLabel.className = 'cs-day-label';
  dayLabel.setAttribute('data-limit-key', 'dayLabel');
  dayLabel.setAttribute('data-limit-max', String(LIMITS.dayLabel));
  dayLabel.textContent = dayInfo.dayLabel || '';
  cell.appendChild(dayLabel);

  if (dayInfo.highlight) {
    cell.classList.add('cs-cell-highlight');
    const caption = document.createElement('div');
    caption.className = 'cs-highlight-caption';
    caption.setAttribute('data-limit-key', 'highlightCaption');
    caption.setAttribute('data-limit-max', String(LIMITS.highlightCaption));
    caption.textContent = dayInfo.highlightCaption || '';
    cell.appendChild(caption);
  }

  return cell;
}

function buildDom(root) {
  const wrap = document.createElement('div');
  wrap.className = 'cs-wrap';
  wrap.setAttribute('data-safecheck', '1');

  const track = document.createElement('div');
  track.className = 'cs-track';
  wrap.appendChild(track);

  root.appendChild(wrap);
  return { wrap, track, cellEls: [], highlightCellEls: [] };
}

function validate(props) {
  const errors = [];
  const days = props.days || [];
  if (days.length < 3 || days.length > 7) {
    errors.push(`CalendarStrip.days 条数应在 3-7 之间,当前 ${days.length}`);
  }
  days.forEach((d, idx) => {
    if (d.dayLabel && d.dayLabel.length > LIMITS.dayLabel) {
      errors.push(`CalendarStrip.days[${idx}].dayLabel 超过 ${LIMITS.dayLabel} 字`);
    }
    if (d.highlightCaption && d.highlightCaption.length > LIMITS.highlightCaption) {
      errors.push(`CalendarStrip.days[${idx}].highlightCaption 超过 ${LIMITS.highlightCaption} 字`);
    }
  });
  return { ok: errors.length === 0, errors };
}

function mount(ctx, props) {
  const refs = buildDom(ctx.root);
  mountRect(refs.wrap, SLOT_LOWER_BAND, props.rect);

  const days = props.days || [];
  refs.cellEls = days.map((d, idx) => {
    const cell = buildDayCell(d, idx);
    refs.track.appendChild(cell);
    if (d.highlight) refs.highlightCellEls.push(cell);
    return cell;
  });
  refs._enterFrom = props.enterLocalFrame ?? 0;
  refs._enterDur = Math.max(1, props.enterDurationFrames ?? 1);
  refs._cellStep = props.cellRevealStepFrames ?? 4;
  refs._framesPerBeat = ctx.clock ? ctx.clock.framesPerBeat : 16;
  refs._offsetFrames = ctx.clock ? ctx.clock.offsetFrames : 0;
  return refs;
}

function update(ctx, props, state) {
  const refs = ctx.refs;
  if (!refs) return;
  const localFrame = state.localFrame;

  const t = Math.min(1, Math.max(0, (localFrame - refs._enterFrom) / refs._enterDur));
  const visible = localFrame >= refs._enterFrom;
  refs.wrap.style.opacity = visible ? '1' : '0';
  const eased = 1 - Math.pow(1 - t, 3);
  // 入场仍用二维 translate,不写 translate3d。
  refs.wrap.style.transform = `translate(${Math.round((1 - eased) * 40)}px, 0)`;

  let allCellsRevealed = true;
  refs.cellEls.forEach((cell, idx) => {
    const revealFrame = refs._enterFrom + idx * refs._cellStep;
    const cellVisible = localFrame >= revealFrame;
    cell.style.opacity = cellVisible ? '1' : '0';
    if (!cellVisible) allCellsRevealed = false;
  });

  // 前景拍点脈冲:只在入场与逐格揭示都完成后才开始,避免和揭示
  // 动效叠加出奇怪的双重变化感。
  if (allCellsRevealed && refs.highlightCellEls.length > 0) {
    const pulse = sinePulse(state.globalFrame, refs._offsetFrames, refs._framesPerBeat);
    const liftAmount = 0.14 * pulse; // 最多提亮 14%
    const bg = lighten(HIGHLIGHT_BASE_HEX, liftAmount);
    refs.highlightCellEls.forEach((cell) => {
      cell.style.background = bg;
    });
  } else {
    // Fix (found by scripts/qa_browser.mjs): before every cell is revealed the highlight colour
    // was never written, so a frame rendered after a later one inherited a stale inline colour
    // (frame 240 of the demo differed between cold start and reverse replay).
    // Resetting to the stylesheet colour makes update() a pure function of (frame, props).
    refs.highlightCellEls.forEach((cell) => {
      cell.style.background = '';
    });
  }
}

export default {
  name: 'CalendarStrip',
  LIMITS,
  validate,
  mount,
  update,
};
