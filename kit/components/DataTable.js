import { mountRect, SLOT_CONTENT_FULL } from '../engine/layout.js';
import { easeOutCubic } from '../engine/easing.js';

const LIMITS = { columnLabel: 6, cellText: 16 };

function validate(props) {
  const errors = [];
  const columns = Array.isArray(props.columns) ? props.columns : [];
  const rows = Array.isArray(props.rows) ? props.rows : [];
  if (columns.length < 2 || columns.length > 5) errors.push('DataTable.columns 必须有 2–5 列');
  if (rows.length < 1 || rows.length > 8) errors.push('DataTable.rows 必须有 1–8 行');

  const keys = new Set();
  columns.forEach((column, i) => {
    const path = `DataTable.columns[${i}]`;
    if (typeof column?.key !== 'string' || !column.key || keys.has(column.key)) {
      errors.push(`${path}.key 必须是非空且不重复的列名`);
    } else {
      keys.add(column.key);
    }
    if (typeof column?.label !== 'string' || column.label.length > LIMITS.columnLabel) {
      errors.push(`${path}.label 必须是 ≤${LIMITS.columnLabel} 字的字符串`);
    }
    if (column?.width != null && (!Number.isFinite(column.width) || column.width <= 0)) {
      errors.push(`${path}.width 必须是正数`);
    }
  });

  rows.forEach((row, i) => {
    const path = `DataTable.rows[${i}]`;
    if (!Number.isFinite(row?.revealAtLocalFrame)) errors.push(`${path}.revealAtLocalFrame 必须是数字`);
    if (row?.rowHighlightAtLocalFrame != null && !Number.isFinite(row.rowHighlightAtLocalFrame)) {
      errors.push(`${path}.rowHighlightAtLocalFrame 必须是数字`);
    }
    const cells = row?.cells;
    if (!cells || typeof cells !== 'object' || Array.isArray(cells)) {
      errors.push(`${path}.cells 必须是按列名索引的对象`);
      return;
    }
    for (const key of keys) {
      if (!Object.hasOwn(cells, key)) errors.push(`${path}.cells 缺少列 ${key}`);
    }
    for (const [key, cell] of Object.entries(cells)) {
      if (!keys.has(key)) errors.push(`${path}.cells 中的 ${key} 没有对应列`);
      if (!cell || typeof cell !== 'object' || Array.isArray(cell)) {
        errors.push(`${path}.cells.${key} 必须是单元格对象`);
        continue;
      }
      for (const field of ['text', 'maskedText']) {
        const value = cell[field];
        if (value != null && (typeof value !== 'string' || value.length > LIMITS.cellText)) {
          errors.push(`${path}.cells.${key}.${field} 必须是 ≤${LIMITS.cellText} 字的字符串`);
        }
      }
      for (const field of ['masked', 'highlight']) {
        if (cell[field] != null && typeof cell[field] !== 'boolean') {
          errors.push(`${path}.cells.${key}.${field} 必须是布尔值`);
        }
      }
    }
  });
  return { ok: errors.length === 0, errors };
}

function appendText(cell, value, limitKey) {
  const label = document.createElement('span');
  label.className = 'dt-text';
  label.dataset.safetext = '1';
  label.dataset.limitKey = limitKey;
  label.dataset.limitMax = String(LIMITS[limitKey]);
  const markWidth = cell.classList.contains('dt-masked') ? 2 : 0;
  label.style.setProperty('--dt-chars', String(Math.max(1, value.length + markWidth)));
  label.textContent = value;
  cell.appendChild(label);
}

function mount(ctx, props) {
  const wrap = document.createElement('div');
  wrap.className = 'dt-wrap';
  wrap.dataset.safecheck = '1';
  mountRect(wrap, SLOT_CONTENT_FULL, props.rect);

  const table = document.createElement('table');
  table.className = 'dt-panel';
  const tracks = props.columns.map(col => col.width == null ? 'minmax(0, 1fr)' : `${col.width}px`);
  table.style.setProperty('--dt-columns', tracks.join(' '));
  table.style.setProperty('--dt-rows', String(props.rows.length));
  const head = table.createTHead().insertRow();
  for (const col of props.columns) {
    const th = document.createElement('th');
    th.scope = 'col';
    appendText(th, col.label, 'columnLabel');
    head.appendChild(th);
  }
  const body = table.createTBody();
  const rows = props.rows.map(row => {
    const tr = body.insertRow();
    for (const col of props.columns) {
      const cell = row.cells[col.key];
      const td = tr.insertCell();
      td.classList.toggle('dt-cell-highlight', !!cell.highlight);
      td.classList.toggle('dt-masked', !!cell.masked);
      const value = cell.masked ? cell.maskedText ?? cell.text : cell.text;
      appendText(td, value ?? '', 'cellText');
    }
    return tr;
  });
  wrap.appendChild(table);
  ctx.root.appendChild(wrap);
  const { offsetFrames = 0, framesPerBeat = 16 } = ctx.clock ?? {};
  return { wrap, table, rows, offsetFrames, framesPerBeat };
}

function update(ctx, props, { localFrame, globalFrame }) {
  if (!ctx.refs) return;
  const { table, rows, offsetFrames, framesPerBeat } = ctx.refs;
  const start = props.enterLocalFrame ?? 0;
  const entered = easeOutCubic((localFrame - start) / Math.max(1, props.enterDurationFrames ?? 1));
  table.style.visibility = localFrame >= start ? 'visible' : 'hidden';
  table.style.transform = `translate(0, ${Math.round((1 - entered) * 12)}px)`;

  const phase = (((globalFrame - offsetFrames) % framesPerBeat) + framesPerBeat) % framesPerBeat;
  const pulse = (1 - Math.cos(2 * Math.PI * phase / framesPerBeat)) / 2;
  table.style.setProperty('--dt-lift', `${14 * pulse}%`);
  rows.forEach((tr, i) => {
    const row = props.rows[i];
    tr.style.visibility = localFrame >= start && localFrame >= row.revealAtLocalFrame ? 'visible' : 'hidden';
    tr.classList.toggle('dt-row-highlight', localFrame >= (row.rowHighlightAtLocalFrame ?? Infinity));
  });
}

export default { name: 'DataTable', LIMITS, validate, mount, update };
