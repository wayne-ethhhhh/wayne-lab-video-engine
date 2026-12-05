// 数字与文案格式化的唯一入口。任何组件需要显示金额 / 天数 / 条数等
// 数字,必须经过 fmtNum —— 它已经负责好 prefix 的拼接,调用方不得
// 再手动拼一次前缀(否则会出现双「¥」这种问题)。模板字符串的变量
// 替换统一走 fillTemplate,不要在组件里手写字符串拼接业务文案。

const KIND_DEFAULT_PREFIX = {
  money: '¥',
};

const KIND_DEFAULT_UNIT = {
  days: '天',
  count: '条',
};

function groupThousands(intStr) {
  const negative = intStr.startsWith('-');
  const digits = negative ? intStr.slice(1) : intStr;
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return negative ? `-${grouped}` : grouped;
}

/**
 * 格式化数字,返回已经包含 prefix 与 unit 的完整字符串。
 * @param {object} opts
 * @param {number|string} opts.value 数值,占位态可传 '?' 等字符串
 * @param {'money'|'days'|'count'|'plain'} [opts.kind='plain']
 * @param {string} [opts.prefix] 显式前缀,留空则按 kind 取默认值
 * @param {string} [opts.unit] 显式单位,留空则按 kind 取默认值
 * @param {number} [opts.decimals=0] 小数位数
 * @returns {string}
 */
export function fmtNum(opts = {}) {
  const {
    value,
    kind = 'plain',
    prefix,
    unit,
    decimals = 0,
  } = opts;

  const effectivePrefix = prefix !== undefined ? prefix : (KIND_DEFAULT_PREFIX[kind] || '');
  const effectiveUnit = unit !== undefined ? unit : (KIND_DEFAULT_UNIT[kind] || '');

  const num = typeof value === 'number' ? value : Number(value);
  let body;
  if (!Number.isFinite(num)) {
    // 非数字占位态(例如蓄力态显示 "?")原样透出,不参与千分位处理
    body = String(value);
  } else {
    const fixed = decimals > 0 ? num.toFixed(decimals) : String(Math.round(num));
    const [intPart, decPart] = fixed.split('.');
    const withCommas = groupThousands(intPart);
    body = decPart ? `${withCommas}.${decPart}` : withCommas;
  }

  return `${effectivePrefix}${body}${effectiveUnit}`;
}

/**
 * 简单模板替换:把 "{name} 的第 {n} 条" 中的 {key} 换成 data[key]。
 * 找不到对应 key 时原样保留占位符,不抛异常,避免整帧渲染失败。
 * @param {string} template
 * @param {Record<string, unknown>} data
 * @returns {string}
 */
export function fillTemplate(template, data) {
  return String(template).replace(/\{(\w+)\}/g, (match, key) => {
    if (data && Object.prototype.hasOwnProperty.call(data, key)) {
      return String(data[key]);
    }
    return match;
  });
}
