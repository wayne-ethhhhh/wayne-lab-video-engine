// 离屏图版烘焙。标题、金句、冲击短词、印章、划线笔迹等"看起来会动
// 但其实是预先画好的图",都要经过这里生成一张位图(canvas),之后
// 每帧只对这张图做 transform / 裁切 / 透明度变化,不在每帧里重新
// measureText 或重新描边投影。
//
// 度量红线(本文件专门避开的两个坑):
//   1) metrics.actualBoundingBoxDescent ?? 系数 —— 用 ?? 而不是 ||。
//      没有下伸部的字(例如纯汉字标题)descent 天然是 0,是合法值,
//      用 || 会把合法的 0 误判成"缺省"从而套用系数,导致基线错位。
//   2) parseFloat(fontString) 不能用来取字号 —— font 简写字符串形如
//      '700 48px "MiSans", sans-serif',parseFloat 从头解析会先吃到
//      '700'(字重),不是 48(字号)。必须用正则 /(\d+(?:\.\d+)?)px/
//      专门摘 px 数值,或者直接用 fontBoundingBoxAscent/Descent 这种
//      与具体字形无关、只与字体本身有关的度量,保证同一字号下不同文字
//      烘焙出的图版基线高度一致。

const PX_PATTERN = /(\d+(?:\.\d+)?)px/;

/** 从 CSS font 简写字符串中取出 px 字号,取不到时返回 null(不是 0)。 */
function parseFontSizePx(fontString) {
  const match = PX_PATTERN.exec(String(fontString || ''));
  if (!match) return null;
  const n = parseFloat(match[1]);
  return Number.isFinite(n) ? n : null;
}

function makeCanvas(width, height) {
  const w = Math.max(1, Math.ceil(width));
  const h = Math.max(1, Math.ceil(height));
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(w, h);
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

/**
 * 取得一段文字在给定字体下的度量。优先用 fontBoundingBoxAscent/Descent
 * (与字体本身绑定,不随字形变化,保证同字号下基线一致);退化到
 * actualBoundingBoxAscent/Descent(与具体字形有关,允许合法的 0);
 * 最后才用"字号 × 经验系数"做兜底,且字号必须来自正则解析,不能用
 * parseFloat(fontString)。全程用 ?? 判空,不用 ||。
 */
function measureFontMetrics(ctx, sampleText, fontString) {
  ctx.font = fontString;
  const m = ctx.measureText(sampleText || '汉字Ag');
  const ascent = m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent ?? null;
  const descent = m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent ?? null;
  if (ascent !== null && descent !== null) {
    return { ascent, descent };
  }
  const px = parseFontSizePx(fontString) ?? 32;
  return {
    ascent: ascent ?? px * 0.82,
    descent: descent ?? px * 0.22,
  };
}

function buildFontString({ fontFamily, fontSize, fontWeight = 800 }) {
  const family = fontFamily || '"MiSans", "Alibaba PuHuiTi", "Noto Sans SC", sans-serif';
  return `${fontWeight} ${fontSize}px ${family}`;
}

/**
 * 烘焙一行"富文本":多个 segment 顺序水平排列,共享同一基线,
 * 每个 segment 可以是纯色或渐变填充。用于"前半句纯黑/纯白 + 后几字
 * 渐变色"的标题花字,以及字幕的"近白字 + 近黑描边"效果。
 *
 * @param {Array<{text:string, color?:string, gradient?:{from:string,to:string,angleDeg?:number}, strokeColor?:string, strokeWidth?:number}>} segments
 * @param {object} opts
 * @param {number} opts.fontSize
 * @param {number} [opts.fontWeight=800]
 * @param {string} [opts.fontFamily]
 * @param {number} [opts.paddingX=12]
 * @param {number} [opts.paddingY=12]
 * @param {string} [opts.align='left'] 'left' | 'center'
 * @returns {{canvas:(HTMLCanvasElement|OffscreenCanvas), width:number, height:number, ascent:number, descent:number}}
 */
export function bakeRichTextPlate(segments, opts = {}) {
  const {
    fontSize,
    fontWeight = 800,
    fontFamily,
    paddingX = 12,
    paddingY = 12,
  } = opts;

  const fontString = buildFontString({ fontFamily, fontSize, fontWeight });

  // 先用一个测量用画布算每段宽度与整体字体度量
  const measureCanvas = makeCanvas(8, 8);
  const measureCtx = measureCanvas.getContext('2d');
  measureCtx.font = fontString;
  measureCtx.textBaseline = 'alphabetic';

  const { ascent, descent } = measureFontMetrics(measureCtx, segments.map((s) => s.text).join(''), fontString);

  let totalWidth = 0;
  const widths = segments.map((seg) => {
    const w = measureCtx.measureText(seg.text).width;
    totalWidth += w;
    return w;
  });

  const plateWidth = totalWidth + paddingX * 2;
  const plateHeight = ascent + descent + paddingY * 2;

  const canvas = makeCanvas(plateWidth, plateHeight);
  const ctx = canvas.getContext('2d');
  ctx.font = fontString;
  ctx.textBaseline = 'alphabetic';

  const baselineY = paddingY + ascent;
  let cursorX = paddingX;

  segments.forEach((seg, idx) => {
    const w = widths[idx];
    if (seg.gradient) {
      const angle = seg.gradient.angleDeg ?? 0;
      const rad = (angle * Math.PI) / 180;
      const dx = Math.cos(rad) * w;
      const dy = Math.sin(rad) * (ascent + descent);
      const grad = ctx.createLinearGradient(
        cursorX,
        baselineY - ascent,
        cursorX + dx,
        baselineY - ascent + dy
      );
      grad.addColorStop(0, seg.gradient.from);
      grad.addColorStop(1, seg.gradient.to);
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = seg.color || '#090A0F';
    }

    if (seg.strokeColor && seg.strokeWidth) {
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.lineWidth = seg.strokeWidth;
      ctx.strokeStyle = seg.strokeColor;
      ctx.strokeText(seg.text, cursorX, baselineY);
    }
    ctx.fillText(seg.text, cursorX, baselineY);
    cursorX += w;
  });

  return { canvas, width: plateWidth, height: plateHeight, ascent, descent };
}

/**
 * 单色文字图版的简化封装(bakeRichTextPlate 的单段别名)。
 */
export function bakeSolidTextPlate(text, opts = {}) {
  return bakeRichTextPlate([{ text, color: opts.color }], opts);
}

/**
 * 渐变文字图版的简化封装,用于标题关键词的蓝紫粉渐变。
 */
export function bakeGradientTextPlate(text, opts = {}) {
  return bakeRichTextPlate(
    [{ text, gradient: { from: opts.from, to: opts.to, angleDeg: opts.angleDeg } }],
    opts
  );
}

/**
 * 字幕专用图版:近白字 + 近黑描边,居中对齐语义由调用方摆放位置
 * 决定(这里只烘焙图,不做页面内布局)。符合"中文 36px/700"规格的
 * 默认值,调用方可覆盖。
 */
export function bakeCaptionPlate(text, opts = {}) {
  const {
    fontSize = 36,
    fontWeight = 700,
    fillColor = '#FBFAFE',
    strokeColor = '#090A0F',
    strokeWidth = 6,
    fontFamily,
    paddingX = 10,
    paddingY = 10,
  } = opts;
  return bakeRichTextPlate(
    [{ text, color: fillColor, strokeColor, strokeWidth }],
    { fontSize, fontWeight, fontFamily, paddingX, paddingY }
  );
}

/**
 * 烘焙一颗很小的四角星装饰(用于渐变关键词旁的点缀)。按
 * (size, color) 缓存,同参数只烘焙一次。
 */
const starCache = new Map();
export function bakeStarGlyph(size = 14, color = '#836DD0') {
  const key = `${size}:${color}`;
  if (starCache.has(key)) return starCache.get(key);

  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;
  const outerR = size / 2;
  const innerR = outerR * 0.38;

  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const outerAngle = (Math.PI / 2) * i;
    const innerAngle = outerAngle + Math.PI / 4;
    const ox = cx + Math.cos(outerAngle) * outerR;
    const oy = cy + Math.sin(outerAngle) * outerR;
    const ix = cx + Math.cos(innerAngle) * innerR;
    const iy = cy + Math.sin(innerAngle) * innerR;
    if (i === 0) ctx.moveTo(ox, oy);
    else ctx.lineTo(ox, oy);
    ctx.lineTo(ix, iy);
  }
  ctx.closePath();
  ctx.fill();

  const result = { canvas, width: size, height: size };
  starCache.set(key, result);
  return result;
}

/**
 * 把一张烘焙图版转换成可直接用作 <img>/CSS background 的 data URL。
 * 仅在图版需要插入 DOM(而不是画到 <canvas> 元素)时使用。
 */
export function plateToDataUrl(plate) {
  const { canvas } = plate;
  if (typeof canvas.convertToBlob === 'function') {
    // OffscreenCanvas 路径:同步场景下退化为 toDataURL 不可用,
    // 调用方应优先直接把 OffscreenCanvas/位图画到可见 canvas 上,
    // 而不是转 data URL。这里仅在普通 HTMLCanvasElement 时同步可用。
    throw new Error('plateToDataUrl: OffscreenCanvas 请直接 drawImage,不要转 dataURL');
  }
  return canvas.toDataURL('image/png');
}
