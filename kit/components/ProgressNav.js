// 顶栏进度条(ProgressNav)。高约 48px,落在 y 160..208,黑底,
// 已走进度条用 x = 1080 * frame / 总帧 的公式每帧精确计算宽度,
// 不使用 CSS transition 去近似这个过程。章节最多 4-5 个短标签,
// 当前项高亮——这是一条全片进度条 + 少量章节标签,不是逐条列出
// 全部场景的横贯导航。
//
// 持久覆盖层:由 stage.js 在 loadProject 时挂载一次,update 在每次
// renderAtFrame 时被直接调用,frameIndex 由 state.globalFrame 提供
// (ProgressNav 的进度是"全局帧 / 全局总帧",不是某个场景的局部帧)。
//
// 本轮根因修复(对应第 1 类"没有槽位"的次生问题,不是真越界):
// 顶栏按规格本来就该比安全区更宽(x 跨 0..1080,是全宽黑底),这不是
// 坐标算错了。此前这里给 .pn-bar 挂了 data-safecheck="1",导致
// validateLayout() 把合法的全宽顶栏误判成"越过安全区左/右界"。
// 修法只去掉这一个属性——顶栏是否该豁免安全区,这条规则现在显式
// 写在 engine/validator.js 的豁免名单里(#overlay-progressnav),不靠
// 这里"记得别挂属性"来维持,双重防线,其余逻辑不变。

const LIMITS = {
  chapterLabel: 6,
};

function buildDom(root) {
  const bar = document.createElement('div');
  bar.className = 'pn-bar';

  const track = document.createElement('div');
  track.className = 'pn-track';
  bar.appendChild(track);

  const fill = document.createElement('div');
  fill.className = 'pn-fill';
  track.appendChild(fill);

  const labelsRow = document.createElement('div');
  labelsRow.className = 'pn-labels';
  bar.appendChild(labelsRow);

  root.appendChild(bar);
  return { bar, track, fill, labelsRow, labelEls: [] };
}

function rebuildLabels(refs, chapters) {
  refs.labelsRow.innerHTML = '';
  refs.labelEls = (chapters || []).slice(0, 5).map((ch) => {
    const el = document.createElement('span');
    el.className = 'pn-label';
    el.setAttribute('data-limit-key', 'chapterLabel');
    el.setAttribute('data-limit-max', String(LIMITS.chapterLabel));
    el.textContent = ch.label || '';
    refs.labelsRow.appendChild(el);
    return { el, atFrame: ch.atFrame || 0 };
  });
}

function validate(props) {
  const errors = [];
  const chapters = (props && props.chapters) || [];
  if (chapters.length > 5) {
    errors.push('ProgressNav: 章节标签数超过 5 个');
  }
  chapters.forEach((ch, idx) => {
    if (ch.label && ch.label.length > LIMITS.chapterLabel) {
      errors.push(`ProgressNav: 第 ${idx} 个章节标签超过 ${LIMITS.chapterLabel} 字`);
    }
  });
  return { ok: errors.length === 0, errors };
}

function mount(ctx, props) {
  const refs = buildDom(ctx.root);
  rebuildLabels(refs, props.chapters);
  refs._lastChapters = props.chapters;
  return refs;
}

function update(ctx, props, state) {
  const refs = ctx.refs;
  const root = (refs && refs.bar) ? null : (ctx.root || null);
  const bar = refs && refs.bar ? refs : null;

  const chapters = (props && props.chapters) || [];
  const totalFrames = Math.max(1, state.totalFrames || 1);
  const frame = state.globalFrame || 0;
  const progress = Math.min(1, Math.max(0, frame / totalFrames));

  if (bar) {
    applyUpdate(bar, chapters, frame, progress);
  } else if (root) {
    const fillEl = root.querySelector('.pn-fill');
    const labelEls = Array.from(root.querySelectorAll('.pn-label'));
    if (fillEl) {
      fillEl.style.width = `${(1080 * progress).toFixed(2)}px`;
    }
    labelEls.forEach((el, idx) => {
      const ch = chapters[idx];
      const isActive = ch && frame >= ch.atFrame;
      el.classList.toggle('pn-label-active', !!isActive);
    });
  }
}

function applyUpdate(refs, chapters, frame, progress) {
  if (refs._lastChapters !== undefined && refs._lastChapters !== chapters) {
    rebuildLabels(refs, chapters);
    refs._lastChapters = chapters;
  }
  refs.fill.style.width = `${(1080 * progress).toFixed(2)}px`;
  refs.labelEls.forEach((entry) => {
    const isActive = frame >= entry.atFrame;
    entry.el.classList.toggle('pn-label-active', isActive);
  });
}

export default {
  name: 'ProgressNav',
  LIMITS,
  validate,
  mount,
  update,
};
