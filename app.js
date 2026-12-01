'use strict';

/* 工程文件既供下载，也作为审片与节点预览的唯一数据源。 */
const FILES = {
  skill: { name: 'libtv-short-drama-skill.yaml', type: 'yaml' },
  comfy: { name: 'comfyui-character-consistency-pulid.json', type: 'json' },
  shots: { name: 'moyuan-ep01-storyboard.json', type: 'json' },
  csv: { name: 'moyuan-ep01-storyboard.csv', type: 'csv' },
};

const NODES = [
  { file: 'shots', summary: '把故事切成可检索的镜号，记录节拍、对白与剪辑时长。',
    params: [['节拍', '4 类'], ['首镜', '3 秒'], ['成片画幅', '9:16']] },
  { file: 'skill', stage: 1, summary: '固定角色朝向、标志道具和九宫格机位，逐镜复用资产 ID。',
    params: [['角色', 'CH-MY-01'], ['场景', 'SC-TM-01'], ['布局', '3 × 3']] },
  { file: 'comfy', ids: [1, 3, 4, 5, 6, 10, 11, 12, 13, 15, 23], summary: '在 ComfyUI 固定身份与姿态。将定帧交给 LibTV 做逐镜 I2V 和导演台运镜。',
    params: [['底模', 'SDXL'], ['身份权重', '0.82'], ['生成采样', '28 步']] },
  { file: 'comfy', ids: [17, 18, 19, 20, 21, 22], summary: '用蒙版局部重绘，按软边界将修复区回贴原帧并检查手、脸与光源。',
    params: [['Denoise', '0.32'], ['Depth', '0.55'], ['OpenPose', '0.45']] },
  { file: 'skill', stage: 4, summary: '将对白、环境音、拟音与音乐分轨，进入剪映时间线对画、对口型和混音。',
    params: [['剪辑', '25 fps'], ['音频', '48 kHz'], ['字幕', '独立 SRT']] },
  { file: 'skill', section: 'rightsQa', summary: '逐镜核对一致性、口型、边界、授权和版本。保留源帧、过程记录与交付清单。',
    params: [['检查粒度', '逐镜'], ['版本', '镜号 + 修订号'], ['凭据', '本机或官方接入']] },
];

const ART = {
  character: '墨渊 · 标准三视图',
  scene: '雨夜镇魔古刹 · 3 × 3 机位表',
  climax: '《墨渊·断魂诏》· 第 1 集高潮定帧',
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const fileUrl = (key) => 'workflows/' + FILES[key].name;
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

const sources = new Map();
function loadSource(key) {
  if (!sources.has(key)) {
    sources.set(key, fetch(fileUrl(key)).then(async (response) => {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const text = (await response.text()).replace(/^\uFEFF/, '');
      return { text, data: FILES[key].type === 'json' ? JSON.parse(text) : null };
    }).catch((error) => {
      sources.delete(key);
      throw error;
    }));
  }
  return sources.get(key);
}

/* 高亮仅处理文本，所有工程内容在插入 DOM 前转义。 */
function showCode(target, text, type) {
  if (type === 'csv' || !type) {
    target.textContent = text;
    return;
  }

  const tokens = type === 'json'
    ? /("(?:\\.|[^"\\])*")(?=\s*:)|("(?:\\.|[^"\\])*")|\b(?:-?\d+(?:\.\d+)?(?:e[+-]?\d+)?|true|false|null)\b/gi
    : /(^[ \t]*#.*$)|((?:^|[ \t-])[\w-]+:)(?=\s|$)|("(?:\\.|[^"\\])*"|'(?:''|[^'])*')|\b(?:\d+(?:\.\d+)?|true|false|null)\b/gm;
  const roles = type === 'json' ? ['key', 'string'] : ['comment', 'key', 'string'];
  let end = 0;
  let html = '';
  for (const match of text.matchAll(tokens)) {
    const role = roles[match.slice(1).findIndex(Boolean)] || 'number';
    html += escapeHtml(text.slice(end, match.index)) + '<span class="syntax-' + role + '">' + escapeHtml(match[0]) + '</span>';
    end = match.index + match[0].length;
  }
  target.innerHTML = html + escapeHtml(text.slice(end));
}

let toastTimer;
function announce(message) {
  $('#toast').textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('#toast').textContent = ''; }, 2450);
}

/* 兼容无剪贴板权限的 HTTP 预览，失败时向用户提供同一份可选择的原文。 */
async function copyText(value) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      announce('已复制到剪贴板');
      return;
    } catch {
      // 进入手动复制对话框前尝试浏览器允许的选中文本复制。
    }
  }
  const previousFocus = document.activeElement;
  const textarea = $('#copy-text');
  if (!$('#copy-dialog').open) $('#copy-dialog').showModal();
  textarea.value = value;
  textarea.focus();
  textarea.select();

  let copied = false;
  try { copied = document.execCommand('copy'); } catch { /* 保留手动选择 */ }
  if (copied) {
    $('#copy-dialog').close();
    previousFocus?.focus();
    announce('已复制到剪贴板');
  }
}

for (const dialog of $$('dialog')) {
  $('[data-close]', dialog).addEventListener('click', () => dialog.close());
  let pressedBackdrop = false;
  const isBackdrop = (event) => {
    if (event.target !== dialog) return false;
    const rect = dialog.getBoundingClientRect();
    return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
  };
  dialog.addEventListener('pointerdown', (event) => { pressedBackdrop = isBackdrop(event); });
  dialog.addEventListener('click', (event) => {
    if (pressedBackdrop && isBackdrop(event)) dialog.close();
    pressedBackdrop = false;
  });
}

const nav = $('#site-nav');
const navToggle = $('.nav-toggle');
function toggleNav(open) {
  nav.classList.toggle('is-open', open);
  navToggle.setAttribute('aria-expanded', String(open));
  navToggle.setAttribute('aria-label', open ? '关闭导航' : '打开导航');
}
navToggle.addEventListener('click', () => toggleNav(navToggle.getAttribute('aria-expanded') === 'false'));
nav.addEventListener('click', (event) => { if (event.target.closest('a')) toggleNav(false); });
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && nav.classList.contains('is-open')) {
    toggleNav(false);
    navToggle.focus();
  }
});
document.addEventListener('pointerdown', (event) => {
  if (nav.classList.contains('is-open') && !event.target.closest('.site-header')) toggleNav(false);
});
matchMedia('(max-width: 720px)').addEventListener('change', () => toggleNav(false));

/* 用真实按钮的几何坐标绘制贝塞尔路径，网格重排后自动重算。 */
const graph = $('#graph');
const graphLinks = $('#graph-links');
const graphButtons = $$('[data-node]', graph);
let activeNode = 0;
let fullInspector = false;
let inspectorSource = null;
let inspectNonce = 0;

function drawGraph() {
  const parent = graph.getBoundingClientRect();
  const boxes = graphButtons.map((button) => button.getBoundingClientRect());
  graphLinks.setAttribute('viewBox', '0 0 ' + parent.width + ' ' + parent.height);
  graphLinks.replaceChildren();
  for (let index = 0; index < boxes.length - 1; index++) {
    const current = boxes[index];
    const next = boxes[index + 1];
    const horizontal = Math.abs(next.top - current.top) < 3;
    const direction = next.left > current.left ? 1 : -1;
    const x1 = (horizontal ? (direction === 1 ? current.right : current.left) : current.left + current.width / 2) - parent.left;
    const x2 = (horizontal ? (direction === 1 ? next.left : next.right) : next.left + next.width / 2) - parent.left;
    const y1 = (horizontal ? current.top + current.height / 2 : current.bottom) - parent.top;
    const y2 = (horizontal ? next.top + next.height / 2 : next.top) - parent.top;
    const midX = (x1 + x2) / 2;
    const midY = (y1 + y2) / 2;
    const bend = horizontal ? Math.min(11, Math.abs(x2 - x1) * 0.44) : 13;
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    const anchors = horizontal
      ? [midX, y1 + bend, midX, y2 - bend]
      : [x1 + bend, midY, x2 + bend, midY];
    path.setAttribute('d', 'M ' + x1 + ' ' + y1 + ' C ' + anchors.join(' ') + ' ' + x2 + ' ' + y2);
    if (index === activeNode || index + 1 === activeNode) path.classList.add('highlight');
    graphLinks.append(path);
  }
}

function yamlExcerpt(text, stage, section) {
  const markers = [...text.matchAll(/^  - id:\s*[^\n]+$/gm)].map((match) => match.index);
  const start = section ? text.search(new RegExp('^' + section + ':', 'm')) : -1;
  if (start >= 0) {
    const next = text.indexOf('\ndefaults:', start);
    return text.slice(start, next >= 0 ? next : text.length).trimEnd();
  }
  if (stage != null && markers[stage] != null) {
    const next = markers[stage + 1] ?? text.length;
    return text.slice(markers[stage], next).trimEnd();
  }
  return text;
}

function inspectorExcerpt(node, source) {
  if (node.file === 'shots') return JSON.stringify(source.data.shots[0], null, 2);
  if (node.file === 'skill') return yamlExcerpt(source.text, node.stage, node.section);
  const nodes = source.data.nodes.filter(({ id }) => node.ids.includes(id)).map(({ id, type, title, widgets_values }) => ({
    id, type, title, widgets_values,
  }));
  const links = source.data.links.filter(([, from, , to]) => node.ids.includes(from) || node.ids.includes(to));
  return JSON.stringify({ nodes, links }, null, 2);
}

function renderInspectorCode() {
  const node = NODES[activeNode];
  const value = fullInspector ? inspectorSource.text : inspectorExcerpt(node, inspectorSource);
  showCode($('#inspector-code'), value, FILES[node.file].type);
  $('#inspect-pre').scrollTo(0, 0);
}
async function selectNode(index) {
  const request = ++inspectNonce;
  activeNode = index;
  fullInspector = false;
  inspectorSource = null;
  const node = NODES[index];
  graphButtons.forEach((button, buttonIndex) => button.setAttribute('aria-pressed', String(buttonIndex === index)));
  drawGraph();
  $('#inspector-index').textContent = String(index + 1).padStart(2, '0') + ' / 06';
  $('#inspector-title').textContent = $('strong', graphButtons[index]).textContent;
  $('#inspector-summary').textContent = node.summary;
  $('#inspector-params').innerHTML = node.params.map(([label, value]) => '<div><dt>' + escapeHtml(label) + '</dt><dd>' + escapeHtml(value) + '</dd></div>').join('');
  $('#inspector-filename').textContent = FILES[node.file].name;
  $('#inspector-download').href = fileUrl(node.file);
  $('#inspector-code').textContent = '正在读取工程文件…';
  $('#inspector-copy').disabled = true;
  const expand = $('#inspector-expand');
  expand.disabled = true;
  expand.textContent = '全文';
  expand.setAttribute('aria-expanded', 'false');
  try {
    const source = await loadSource(node.file);
    if (request !== inspectNonce) return;
    inspectorSource = source;
    renderInspectorCode();
    expand.disabled = false;
    $('#inspector-copy').disabled = false;
  } catch {
    if (request === inspectNonce) $('#inspector-code').textContent = '读取失败。重新选择当前节点，或直接下载源文件。';
  }
}

for (const [index, button] of graphButtons.entries()) {
  button.addEventListener('click', () => selectNode(index));
  button.addEventListener('keydown', (event) => {
    const changes = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    if (!(event.key in changes)) return;
    event.preventDefault();
    const next = (index + changes[event.key] + graphButtons.length) % graphButtons.length;
    graphButtons[next].focus();
    selectNode(next);
  });
}
const graphObserver = new ResizeObserver(drawGraph);
graphObserver.observe(graph);
for (const button of graphButtons) graphObserver.observe(button);

$('#inspector-expand').addEventListener('click', (event) => {
  fullInspector = !fullInspector;
  event.currentTarget.setAttribute('aria-expanded', String(fullInspector));
  event.currentTarget.textContent = fullInspector ? '节点节选' : '全文';
  renderInspectorCode();
});
$('#inspector-copy').addEventListener('click', () => copyText(inspectorSource.text));
selectNode(0);

/* 图片单独处理迟到与失败状态，灯箱只打开已解码的资产。 */
for (const image of $$('.studio-image, .hero-image img')) {
  const syncImage = () => {
    const ready = image.naturalWidth > 0;
    image.classList.toggle('is-ready', ready);
    image.classList.toggle('is-missing', !ready);
    const opener = image.closest('[data-art]');
    if (opener) opener.disabled = !ready;
    const state = $('.image-state', image.parentElement);
    if (state) state.hidden = ready;
    if (!ready && image.closest('.hero-image')) $('.hero-credit').hidden = true;
  };
  image.addEventListener('load', syncImage);
  image.addEventListener('error', syncImage);
  if (image.complete) syncImage();
}

const lightbox = $('#lightbox');
const lightboxImage = $('#lightbox-image');
const lightboxStage = $('#lightbox-stage');
let zoom = 1;
function setZoom(value) {
  zoom = Math.max(1, Math.min(3, value));
  const fitWidth = Math.min(
    lightboxStage.clientWidth,
    (window.innerHeight * .9 - 140) / Math.max(lightboxImage.naturalHeight / lightboxImage.naturalWidth, .01),
  );
  const base = zoom === 1 ? '100%' : Math.max(1, fitWidth) * zoom + 'px';
  lightboxImage.style.setProperty('--art-width', base);
  lightboxImage.style.maxHeight = zoom === 1 ? 'calc(90dvh - 140px)' : 'none';
  lightboxImage.style.objectFit = zoom === 1 ? 'contain' : '';
  $('#zoom-value').value = Math.round(zoom * 100) + '%';
  $('#zoom-out').disabled = zoom === 1;
  $('#zoom-reset').disabled = zoom === 1;
  $('#zoom-in').disabled = zoom === 3;
  if (zoom === 1) lightboxStage.scrollTo(0, 0);
}

for (const button of $$('[data-art]')) {
  button.addEventListener('click', () => {
    const image = $('img', button);
    $('#lightbox-title').textContent = ART[button.dataset.art];
    lightboxImage.alt = image.alt;
    lightboxImage.src = image.currentSrc || image.src;
    lightbox.showModal();
    setZoom(1);
  });
}
$('#zoom-out').addEventListener('click', () => setZoom(zoom - .5));
$('#zoom-in').addEventListener('click', () => setZoom(zoom + .5));
$('#zoom-reset').addEventListener('click', () => setZoom(1));
window.addEventListener('resize', () => { if (lightbox.open) setZoom(1); });

for (const button of $$('[data-copy]')) {
  button.addEventListener('click', () => copyText(document.getElementById(button.dataset.copy).textContent.trim()));
}

const compareRange = $('#compare-range');
const compareStage = $('#compare-stage');
function updateComparison() {
  const value = Number(compareRange.value);
  compareStage.style.setProperty('--position', value + '%');
  $('#compare-value').value = value + '% / ' + (100 - value) + '%';
  compareRange.setAttribute('aria-valuetext', '左侧修复前 ' + value + '%，右侧修复后 ' + (100 - value) + '%');
}
function moveComparison(event) {
  const track = compareRange.getBoundingClientRect();
  compareRange.value = String(Math.round((event.clientX - track.left) / track.width * 100));
  updateComparison();
}

compareRange.addEventListener('input', updateComparison);
compareRange.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || !event.isPrimary) return;
  event.preventDefault();
  compareRange.focus({ preventScroll: true });
  compareRange.setPointerCapture(event.pointerId);
  moveComparison(event);
});
compareRange.addEventListener('pointermove', (event) => {
  if (compareRange.hasPointerCapture(event.pointerId)) moveComparison(event);
});
updateComparison();

/* 筛选、搜索、卡片和导出共享同一结果集。 */
const smallViewport = matchMedia('(max-width: 720px)');
const storyState = { project: null, beat: '', query: '', view: smallViewport.matches ? 'cards' : 'table', customView: false, results: [] };
const shotResults = $('#shot-results');
const shotSearch = $('#shot-search');
const overview = (shot) => escapeHtml(shot.id + ' · ' + shot.beat + ' · ' + shot.duration + ' s');
const copyActions = (shot) => '<button class="text-button" type="button" data-prompt="promptZh" data-shot="' +
  escapeHtml(shot.id) + '" aria-label="复制 ' + escapeHtml(shot.id) + ' 中文 Prompt">复制中文</button>' +
  '<button class="text-button" type="button" data-prompt="promptEn" data-shot="' + escapeHtml(shot.id) +
  '" aria-label="复制 ' + escapeHtml(shot.id) + ' 英文 Prompt">复制英文</button>';
const shotButton = (shot, label) => '<button class="text-button shot-open" type="button" data-open-shot="' + escapeHtml(shot.id) +
  '" aria-label="查看 ' + escapeHtml(shot.id) + ' 分镜详情">' + escapeHtml(label) + '</button>';
const qcStatus = (shot) => ({
  planned: '待出片审验',
  repair_planned: '局部修复待验证',
  review_pending: '待人工复核',
})[shot.qc.status] || shot.qc.status;

function renderCards(shots) {
  return '<div class="shot-card-grid">' + shots.map((shot) => '<article class="shot-card">' +
    '<span class="mono shot-number">' + overview(shot) + '</span><h3>' + escapeHtml(shot.title) +
    '</h3><p>' + escapeHtml(shot.size + ' / ' + shot.camera) + '</p><p>' + escapeHtml(qcStatus(shot)) +
    '</p><div class="actions compact">' + shotButton(shot, '查看分镜') + copyActions(shot) + '</div></article>').join('') + '</div>';
}
function renderTable(shots) {
  const columns = ['镜号', '镜头', '时长', '节拍', '景别与运镜', '质检状态', 'Prompt'];
  const header = columns.map((column) => '<th scope="col">' + column + '</th>').join('');
  const rows = shots.map((shot) => '<tr><td class="mono shot-number">' + escapeHtml(shot.id) + '</td><td>' +
    shotButton(shot, shot.title) + '</td><td class="mono">' + escapeHtml(shot.duration) + ' s</td><td>' +
    escapeHtml(shot.beat) + '</td><td>' + escapeHtml(shot.size + ' / ' + shot.camera) + '</td><td>' +
    escapeHtml(qcStatus(shot)) + '</td><td><div class="actions compact">' + copyActions(shot) + '</div></td></tr>').join('');
  return '<div class="table-wrap" tabindex="0" role="region" aria-label="分镜表，可横向滚动"><table class="shot-table" aria-label="结构化分镜表">' +
    '<thead><tr>' + header + '</tr></thead><tbody>' + rows + '</tbody></table></div>';
}
function renderStoryboard() {
  for (const button of $$('[data-view]')) button.setAttribute('aria-pressed', String(button.dataset.view === storyState.view));
  for (const button of $$('[data-beat]')) button.setAttribute('aria-pressed', String(button.dataset.beat === storyState.beat));
  if (!storyState.project) return;
  const query = storyState.query.normalize('NFKC').trim().toLowerCase().split(/\s+/).filter(Boolean);
  const all = storyState.project.shots;
  storyState.results = all.filter((shot) => {
    const matchesBeat = !storyState.beat || shot.beat === storyState.beat;
    const text = JSON.stringify(shot).normalize('NFKC').toLowerCase();
    return matchesBeat && query.every((term) => text.includes(term));
  });
  const shots = storyState.results;
  const time = shots.reduce((sum, shot) => sum + shot.duration, 0);
  $('#shot-count').textContent = shots.length + ' / ' + all.length + ' 镜 · ' + time + ' 秒';
  $('#export-csv').disabled = !shots.length;
  $('#export-json').disabled = !shots.length;
  shotResults.setAttribute('aria-busy', 'false');
  if (shots.length) {
    shotResults.innerHTML = storyState.view === 'cards' ? renderCards(shots) : renderTable(shots);
  } else {
    shotResults.innerHTML = '<div class="empty-state"><strong>没有匹配的分镜</strong><span>换一个关键词或清除节拍筛选。</span><button class="button outline" data-clear-shots type="button">清除筛选</button></div>';
  }
}

async function loadStoryboard() {
  shotResults.setAttribute('aria-busy', 'true');
  shotResults.replaceChildren();
  $('#shot-count').textContent = '正在读取 12 镜分镜…';
  try {
    const source = await loadSource('shots');
    storyState.project = source.data;
    renderStoryboard();
  } catch {
    shotResults.setAttribute('aria-busy', 'false');
    $('#shot-count').textContent = '分镜读取失败';
    shotResults.innerHTML = '<div class="empty-state"><strong>请检查当前页面的网络连接。</strong><button class="button outline" type="button" data-retry-shots>重试</button></div>';
  }
}

$('#beats').addEventListener('click', (event) => {
  const button = event.target.closest('[data-beat]');
  if (!button) return;
  storyState.beat = button.dataset.beat;
  renderStoryboard();
});
$('#view-toggle').addEventListener('click', (event) => {
  const button = event.target.closest('[data-view]');
  if (!button) return;
  storyState.view = button.dataset.view;
  storyState.customView = true;
  renderStoryboard();
});
smallViewport.addEventListener('change', ({ matches }) => {
  if (storyState.customView) return;
  storyState.view = matches ? 'cards' : 'table';
  renderStoryboard();
});
shotSearch.addEventListener('input', () => {
  storyState.query = shotSearch.value;
  renderStoryboard();
});
shotResults.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.hasAttribute('data-retry-shots')) { loadStoryboard(); return; }
  if (button.hasAttribute('data-clear-shots')) {
    storyState.beat = '';
    storyState.query = '';
    shotSearch.value = '';
    renderStoryboard();
    shotSearch.focus();
    return;
  }
  const shot = storyState.project?.shots.find((item) => item.id === (button.dataset.openShot || button.dataset.shot));
  if (!shot) return;
  if (button.dataset.prompt) copyText(shot[button.dataset.prompt]);
  else showShotDetail(shot);
});

let detailShot = null;
function showShotDetail(shot) {
  detailShot = shot;
  $('#shot-dialog-title').textContent = shot.id + ' · ' + shot.title;
  const data = [
    ['节拍', shot.beat], ['时间线时长', shot.duration + ' 秒'], ['景别', shot.size], ['运镜', shot.camera],
    ['角色锚点', shot.anchorId], ['场景机位', shot.sceneId], ['对白', shot.dialogue], ['BGM', shot.bgm],
    ['SFX', shot.sfx], ['质检状态', qcStatus(shot)], ['修复记录', shot.qc.notes],
  ];
  const details = data.map(([label, value]) => '<div><dt>' + escapeHtml(label) + '</dt><dd>' + escapeHtml(value) + '</dd></div>').join('');
  const prompts = [['promptZh', '中文 Prompt'], ['promptEn', 'English Prompt']].map(([key, label]) =>
    '<div class="prompt-box"><h3>' + label + '</h3><p>' + escapeHtml(shot[key]) + '</p><button class="button outline" type="button" data-detail-prompt="' +
    key + '">复制 ' + label + '</button></div>').join('');
  $('#shot-detail').innerHTML = '<dl>' + details + '</dl><h3>首尾帧与 I2V 参数</h3><pre tabindex="0"><code id="shot-i2v"></code></pre>' + prompts;
  showCode($('#shot-i2v'), JSON.stringify(shot.i2v, null, 2), 'json');
  $('#shot-dialog').showModal();
}
$('#shot-detail').addEventListener('click', (event) => {
  const button = event.target.closest('[data-detail-prompt]');
  if (button) copyText(detailShot[button.dataset.detailPrompt]);
});

function downloadBlob(contents, mime, filename) {
  const url = URL.createObjectURL(new Blob([contents], { type: mime }));
  const link = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  // 延迟释放，允许移动浏览器完成下载交接。
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
function flattenShot(shot, project) {
  const meta = { title: project.title, episode: project.episode, fps: project.fps, aspectRatio: project.aspectRatio };
  const fields = Object.entries(shot).flatMap(([key, value]) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return [[key === 'title' ? 'shotTitle' : key, value]];
    return Object.entries(value).map(([part, field]) => [key + '.' + part, field]);
  });
  return { ...meta, ...Object.fromEntries(fields) };
}
function csvCell(value) {
  const text = typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? '');
  const safe = typeof value === 'string' && /^[=+\-@\t\r]/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}
function exportStoryboard(format) {
  const shots = storyState.results;
  if (!shots.length) return;
  const base = 'moyuan-ep01-' + (shots.length === storyState.project.shots.length ? 'storyboard' : 'selection');
  if (format === 'json') {
    const data = { ...storyState.project, shots };
    downloadBlob(JSON.stringify(data, null, 2) + '\n', 'application/json;charset=utf-8', base + '.json');
  } else {
    const rows = shots.map((shot) => flattenShot(shot, storyState.project));
    const headers = [...new Set(rows.flatMap(Object.keys))];
    const csv = '\uFEFF' + [headers, ...rows.map((row) => headers.map((key) => row[key]))]
      .map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
    downloadBlob(csv, 'text/csv;charset=utf-8', base + '.csv');
  }
  announce('已导出 ' + shots.length + ' 镜');
}
$('#export-csv').addEventListener('click', () => exportStoryboard('csv'));
$('#export-json').addEventListener('click', () => exportStoryboard('json'));
renderStoryboard();
loadStoryboard();

/* 工作流文件在线预览与原始下载共用同一文件路径。 */
const preview = $('#preview-dialog');
let previewSource = '';
let previewNonce = 0;
for (const button of $$('[data-preview]')) {
  button.addEventListener('click', async () => {
    const request = ++previewNonce;
    const key = button.dataset.preview;
    const target = $('#preview-code');
    previewSource = '';
    $('#preview-title').textContent = FILES[key].name;
    $('#preview-download').href = fileUrl(key);
    $('#preview-copy').disabled = true;
    target.textContent = '正在读取工程文件…';
    preview.showModal();
    try {
      const source = await loadSource(key);
      if (request !== previewNonce || !preview.open) return;
      previewSource = source.text;
      showCode(target, source.text, FILES[key].type);
      target.parentElement.scrollTo(0, 0);
      $('#preview-copy').disabled = false;
    } catch {
      if (request === previewNonce) target.textContent = '读取失败。可关闭并重试预览，或直接下载源文件。';
    }
  });
}
$('#preview-copy').addEventListener('click', () => copyText(previewSource));

const reels = $$('.reel video');
for (const video of reels) {
  video.addEventListener('play', () => {
    for (const other of reels) if (other !== video && !other.paused) other.pause();
  });
}
