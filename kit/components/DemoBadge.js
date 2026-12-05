// 全片唯一的"演示数据"角标。meta.mock===true 时常驻显示,不随场景
// 切换消失或重新入场(由 stage.js 作为持久覆盖层挂载一次,不走场景
// 时间轴)。其他组件不得各自再实现一套"演示数据"提示,统一引用
// 这一个。
//
// 本轮根因修复(对应第 1 类):旧坐标用 CSS right:60px/bottom:170px
// 相对*画布边界*(1080x1920)做偏移,没人折算回安全区(x60..920,
// y160..1500),导致角标右边界 1020、下边界 1750,真的越出安全区——
// 这跟 ProgressNav 的"校验器误报"不是同一类问题,这里是坐标本身
// 算错了,必须改坐标,不能靠放宽校验混过去。改法:坐标统一交给
// engine/layout.js 的 DEMO_BADGE_RECT(唯一真相来源),通过
// mountRect() 写入 inline style,支持 props.rect 覆盖。
// 另加一道细边框,保证角标在暗场的近黑底色上也有清晰轮廓,不依赖
// 判断当前是亮场还是暗场来切换两套配色(角标是跨场景常驻的持久
// 覆盖层,本来就不该在自己的更新逻辑里猜当前活跃场景是哪个)。

import { mountRect, DEMO_BADGE_RECT } from '../engine/layout.js';

const LIMITS = {
  text: 6,
};

function buildDom(root) {
  const badge = document.createElement('div');
  badge.className = 'demo-badge-pill';
  badge.setAttribute('data-safecheck', '1');
  badge.setAttribute('data-limit-key', 'text');
  badge.setAttribute('data-limit-max', String(LIMITS.text));

  const dot = document.createElement('span');
  dot.className = 'demo-badge-dot';
  badge.appendChild(dot);

  const text = document.createElement('span');
  text.className = 'demo-badge-text';
  text.textContent = '演示数据';
  badge.appendChild(text);

  root.appendChild(badge);
  return { badge, text };
}

function validate(props) {
  const errors = [];
  if (props && props.text && String(props.text).length > LIMITS.text) {
    errors.push(`DemoBadge.text 超过 ${LIMITS.text} 字`);
  }
  return { ok: errors.length === 0, errors };
}

function mount(ctx, props) {
  const refs = buildDom(ctx.root);
  mountRect(refs.badge, DEMO_BADGE_RECT, props && props.rect);
  if (props && props.text) {
    refs.text.textContent = props.text;
  }
  return refs;
}

function update(ctx, props, state) {
  // 角标文案固定,不随帧变化;这里只做存在性兜底,不产生逐帧开销。
  void state;
  if (props && props.text && ctx.refs && ctx.refs.text) {
    ctx.refs.text.textContent = props.text;
  }
}

export default {
  name: 'DemoBadge',
  LIMITS,
  validate,
  mount,
  update,
};
