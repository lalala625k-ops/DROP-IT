import { ext, HOST_ORIGINS, hasHostPermissions } from './ext-api.js';
import { webUrl } from './core.js';
import { writeImageWithSource, dataUrlToBlob } from './clipboard.js';

const $ = id => document.getElementById(id);
const send = (type, fields = {}) => ext.runtime.sendMessage({ target: 'background', type, ...fields });
let busy = false;
let itemId;

function showStatus(message, state = '') {
  $('status').textContent = message;
  $('status').dataset.state = state;
}

function sourceUrl() {
  const value = webUrl($('source').value.trim());
  if (!value) throw new Error('请输入完整的 HTTP 或 HTTPS 网页链接。');
  return value;
}

function updateLink() {
  const link = webUrl($('source').value.trim());
  $('open-source').hidden = !link;
  if (link) $('open-source').href = link;
  else $('open-source').removeAttribute('href');
}

async function refreshPermissions(granted) {
  const allowed = typeof granted === 'boolean' ? granted : await hasHostPermissions();
  $('permission-banner').hidden = allowed;
}

async function refresh() {
  await refreshPermissions();
  const state = await send('GET_STATE');
  if (!state.ok) throw new Error(state.error);
  showStatus(state.message || '在网页图片上右键开始。', state.state);
  $('empty').hidden = !!state.item;
  $('result').hidden = !state.item;
  if (state.item) {
    itemId = state.item.id;
    $('preview').src = state.item.preview;
    $('dimensions').textContent = `${state.item.width} × ${state.item.height} px`;
    $('source-kind').textContent = state.item.sourceKind;
    $('source').value = state.item.sourceUrl;
    updateLink();
  }
}

async function run(action) {
  if (busy) return;
  busy = true;
  document.querySelectorAll('button').forEach(button => { button.disabled = true; });
  try { await action(); }
  catch (error) { showStatus(error.message || '操作失败，请重试。', 'error'); }
  finally {
    busy = false;
    document.querySelectorAll('button').forEach(button => { button.disabled = false; });
  }
}

$('grant-hosts').addEventListener('click', () => {
  if (busy || !ext.permissions?.request) return;
  // Request permissions synchronously within the click turn so browsers preserve the user gesture.
  const request = ext.permissions.request({ origins: HOST_ORIGINS });
  run(async () => {
    const granted = await request;
    await refreshPermissions(granted);
    if (granted) {
      showStatus('已授权访问网页；刷新已打开的网页后拖图即可携带出处。', 'copied');
    } else {
      showStatus('未授予网页访问权限，部分网站可能无法自动带出处或读取图片。', 'ready');
    }
  });
});

$('source').addEventListener('input', updateLink);
$('copy').addEventListener('click', () => run(async () => {
  const response = await send('GET_DATA', { sourceUrl: sourceUrl(), itemId });
  if (!response.ok) throw new Error(response.error);
  const png = dataUrlToBlob(response.item.dataUrl);
  await writeImageWithSource(response.item, png);
  const marked = await send('COPIED', { itemId });
  if (!marked.ok) throw new Error(marked.error);
  showStatus('已复制图片和原链接。', 'copied');
}));

for (const format of ['html', 'png']) {
  $(`save-${format}`).addEventListener('click', () => run(async () => {
    const response = await send('DOWNLOAD', { format, sourceUrl: sourceUrl(), itemId });
    if (!response.ok) throw new Error(response.error);
    showStatus('已打开保存窗口。');
  }));
}

$('clear').addEventListener('click', () => run(async () => {
  const response = await send('CLEAR');
  if (!response.ok) throw new Error(response.error);
  await refresh();
}));

ext.storage.onChanged.addListener((changes, area) => {
  if (area === 'session' && (changes.state || changes.message) && !busy) {
    (async () => {
      try { await refresh(); }
      catch (error) { showStatus(error.message, 'error'); }
    })();
  }
});

for (const event of [ext.permissions?.onAdded, ext.permissions?.onRemoved]) {
  event?.addListener(() => {
    (async () => {
      try { await refreshPermissions(); }
      catch {}
    })();
  });
}

(async () => {
  try { await refresh(); }
  catch (error) { showStatus(error.message, 'error'); }
})();
