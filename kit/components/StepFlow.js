import { mountRect, SLOT_CONTENT_FULL } from '../engine/layout.js';
import { easeOutCubic, lerp } from '../engine/easing.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const LIMITS = { label: 6 };
const MOVE_FRAMES = 8;
const ICON_PATHS = {
  calendar: 'M4 6h16v15H4z M4 11h16 M8 3v5 M16 3v5 M8 15h2 M14 15h2',
  bell: 'M5 17c2-2 2-4 2-7a5 5 0 0 1 10 0c0 3 0 5 2 7z M10 20a2.3 2.3 0 0 0 4 0 M12 3v2',
  flag: 'M5 21V4c4-4 8 4 14 0v10c-6 4-10-4-14 0',
  mail: 'M3 5h18v14H3z M3 6l9 7 9-7',
  check: 'M4 12l5 5L20 6',
};

function validate(props) {
  const errors = [];
  const steps = Array.isArray(props.steps) ? props.steps : [];
  if (steps.length < 2 || steps.length > 6) errors.push('StepFlow.steps 必须有 2–6 步');
  steps.forEach((step, i) => {
    const path = `StepFlow.steps[${i}]`;
    if (typeof step?.label !== 'string' || step.label.length > LIMITS.label) {
      errors.push(`${path}.label 必须是 ≤${LIMITS.label} 字的字符串`);
    }
    if (step?.icon != null && (typeof step.icon !== 'string' || !Object.hasOwn(ICON_PATHS, step.icon))) {
      errors.push(`${path}.icon 非法`);
    }
    if (step?.mode != null && !['auto', 'confirm'].includes(step.mode)) errors.push(`${path}.mode 非法`);
    if (!Number.isFinite(step?.activeAtLocalFrame)) errors.push(`${path}.activeAtLocalFrame 必须是数字`);
    if (step?.confirmedAtLocalFrame != null && !Number.isFinite(step.confirmedAtLocalFrame)) {
      errors.push(`${path}.confirmedAtLocalFrame 必须是数字`);
    }
  });
  return { ok: errors.length === 0, errors };
}

function makeIcon(name) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', ICON_PATHS[name]);
  svg.appendChild(path);
  return svg;
}

function mount(ctx, props) {
  const wrap = document.createElement('div');
  wrap.className = 'sf-wrap';
  wrap.dataset.safecheck = '1';
  mountRect(wrap, SLOT_CONTENT_FULL, props.rect);

  const card = document.createElement('div');
  card.className = 'sf-card';
  card.style.setProperty('--sf-count', String(props.steps.length));
  const track = document.createElement('div');
  track.className = 'sf-track';
  const list = document.createElement('ol');
  list.className = 'sf-list';
  const marker = document.createElement('span');
  marker.className = 'sf-marker';
  marker.setAttribute('aria-hidden', 'true');

  const starts = new Map();
  const items = props.steps.map((step, index) => {
    const item = document.createElement('li');
    item.className = 'sf-step';
    const node = document.createElement('span');
    node.className = 'sf-node';
    node.appendChild(makeIcon(step.icon ?? 'check'));
    const label = document.createElement('span');
    label.className = 'sf-label';
    label.dataset.safetext = '1';
    label.dataset.limitKey = 'label';
    label.dataset.limitMax = String(LIMITS.label);
    label.textContent = step.label;
    const status = document.createElement('span');
    status.className = 'sf-status';
    item.append(node, label, status);
    list.appendChild(item);
    starts.set(step.activeAtLocalFrame, index);
    return { item, status };
  });
  // 显示顺序取自数组，标记按触发帧移动。同帧点亮多步时停在最后一步。
  const events = Array.from(starts, ([frame, index]) => ({ frame, index })).sort((a, b) => a.frame - b.frame);
  track.append(list, marker);
  card.appendChild(track);
  wrap.appendChild(card);
  ctx.root.appendChild(wrap);
  const { offsetFrames = 0, framesPerBeat = 16 } = ctx.clock ?? {};
  return { wrap, card, marker, items, events, offsetFrames, framesPerBeat };
}

function update(ctx, props, { localFrame, globalFrame }) {
  if (!ctx.refs) return;
  const { card, marker, items, events, offsetFrames, framesPerBeat } = ctx.refs;
  const start = props.enterLocalFrame ?? 0;
  const entered = easeOutCubic((localFrame - start) / Math.max(1, props.enterDurationFrames ?? 1));
  card.style.visibility = localFrame >= start ? 'visible' : 'hidden';
  card.style.transform = `translate(0, ${Math.round((1 - entered) * 12)}px)`;

  const phase = (((globalFrame - offsetFrames) % framesPerBeat) + framesPerBeat) % framesPerBeat;
  const pulse = (1 - Math.cos(2 * Math.PI * phase / framesPerBeat)) / 2;
  card.style.setProperty('--sf-lift', `${14 * pulse}%`);

  const eventIdx = events.findLastIndex(event => event.frame <= localFrame);
  const current = events[eventIdx];
  marker.hidden = !current;
  let position = 0;
  if (current) {
    const from = events[eventIdx - 1]?.index ?? current.index;
    const nextFrame = events[eventIdx + 1]?.frame ?? Infinity;
    const duration = Math.min(MOVE_FRAMES, nextFrame - current.frame);
    const t = easeOutCubic((localFrame - current.frame) / duration);
    position = lerp(from, current.index, t);
  }
  marker.style.top = `${(position + 0.5) * 100 / items.length}%`;

  items.forEach(({ item, status }, index) => {
    const step = props.steps[index];
    const reached = localFrame >= step.activeAtLocalFrame;
    const active = index === current?.index;
    if (active) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');

    let stepState = 'upcoming';
    let statusText = '自动';
    if (step.mode === 'confirm') {
      statusText = '需确认';
      if (localFrame >= (step.confirmedAtLocalFrame ?? step.activeAtLocalFrame)) {
        stepState = 'confirmed';
        statusText = '已确认';
      } else if (reached) {
        stepState = 'pending';
        statusText = '待确认';
      }
    } else if (reached) {
      stepState = active ? 'active' : 'done';
    }
    item.dataset.state = stepState;
    status.textContent = statusText;
  });
}

export default { name: 'StepFlow', LIMITS, validate, mount, update };
