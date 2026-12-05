// 扁平人物。供其他组件(ChatCard 头像、清单场景的小人等)复用的
// 最小人物单元:椭圆头、色块衣服、几乎没有四官(只给两点眼睛,
// 不画嘴/眉/鼻,保持"卡通在形状,专业在信息结构"的克制)。
// 不是独立场景组件,没有 mount/update 的时间轴契约,是一个纯函数
// 式的 DOM 构造器,供其他组件在自己的 mount() 里调用。

const OUTFIT_TOKENS = ['--cart-fc-outfit-a', '--cart-fc-outfit-b', '--cart-fc-outfit-c', '--cart-fc-outfit-d'];

/**
 * 创建一个扁平人物节点。
 * @param {object} opts
 * @param {number} [opts.size=72] 人物整体高度(px,画布坐标)
 * @param {number} [opts.outfitIndex=0] 衣服颜色从 OUTFIT_TOKENS 中取第几个
 * @param {string} [opts.label] 可选的单字母/短文字标签(如头像场景下的姓名首字)
 * @returns {HTMLElement}
 */
export function createFlatCharacter(opts = {}) {
  const { size = 72, outfitIndex = 0, label } = opts;
  const outfitVar = OUTFIT_TOKENS[((outfitIndex % OUTFIT_TOKENS.length) + OUTFIT_TOKENS.length) % OUTFIT_TOKENS.length];

  const root = document.createElement('div');
  root.className = 'fc-root';
  root.style.width = `${size}px`;
  root.style.height = `${size}px`;

  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', '100%');
  svg.classList.add('fc-svg');

  // 身体:圆角矩形色块衣服
  const body = document.createElementNS(svgNS, 'rect');
  body.setAttribute('x', '22');
  body.setAttribute('y', '46');
  body.setAttribute('width', '56');
  body.setAttribute('height', '46');
  body.setAttribute('rx', '18');
  body.setAttribute('fill', `var(${outfitVar})`);
  svg.appendChild(body);

  // 头:椭圆
  const head = document.createElementNS(svgNS, 'ellipse');
  head.setAttribute('cx', '50');
  head.setAttribute('cy', '34');
  head.setAttribute('rx', '24');
  head.setAttribute('ry', '26');
  head.setAttribute('fill', 'var(--cart-fc-head)');
  svg.appendChild(head);

  // 眼睛:两个小圆点,不画其他五官
  [40, 60].forEach((cx) => {
    const eye = document.createElementNS(svgNS, 'circle');
    eye.setAttribute('cx', String(cx));
    eye.setAttribute('cy', '32');
    eye.setAttribute('r', '2.6');
    eye.setAttribute('fill', 'var(--cart-mascot-outline)');
    svg.appendChild(eye);
  });

  root.appendChild(svg);

  if (label) {
    const tag = document.createElement('div');
    tag.className = 'fc-label';
    tag.textContent = label;
    root.appendChild(tag);
  }

  return root;
}

/**
 * 更新已创建的扁平人物节点的衣服颜色/标签(供需要按拍点切换
 * 服装色的场景调用,避免重复创建 DOM)。
 */
export function updateFlatCharacter(root, opts = {}) {
  if (opts.outfitIndex !== undefined) {
    const outfitVar = OUTFIT_TOKENS[((opts.outfitIndex % OUTFIT_TOKENS.length) + OUTFIT_TOKENS.length) % OUTFIT_TOKENS.length];
    const body = root.querySelector('.fc-svg rect');
    if (body) body.setAttribute('fill', `var(${outfitVar})`);
  }
  if (opts.label !== undefined) {
    let tag = root.querySelector('.fc-label');
    if (!tag && opts.label) {
      tag = document.createElement('div');
      tag.className = 'fc-label';
      root.appendChild(tag);
    }
    if (tag) tag.textContent = opts.label;
  }
}
