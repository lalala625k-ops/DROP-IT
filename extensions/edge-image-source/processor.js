import { ext, hasOffscreenApi } from './ext-api.js';
import { webUrl, offlineHtml, filename } from './core.js';
import { imageBlob, asPng } from './image-data.js';
import { writeImageWithSource, dataUrlToBlob } from './clipboard.js';

const SESSION_ITEM_KEY = 'last_item_snapshot';
const MAX_SESSION_DATA_URL_LENGTH = 6 * 1024 * 1024;

let last = null;
const downloads = new Set();

function canUseSessionCache() {
  return !hasOffscreenApi && Boolean(ext?.storage?.session);
}

async function saveSessionSnapshot(item) {
  if (!canUseSessionCache()) return;
  try {
    if (!item || !item.dataUrl || item.dataUrl.length > MAX_SESSION_DATA_URL_LENGTH) {
      await ext.storage.session.remove(SESSION_ITEM_KEY);
      return;
    }
    const { png: _png, ...serializable } = item;
    await ext.storage.session.set({ [SESSION_ITEM_KEY]: serializable });
  } catch {
    // Session cache is best-effort; keep in-memory state working even on quota errors.
  }
}

async function hydrateFromSession() {
  if (last || !canUseSessionCache()) return;
  try {
    const stored = await ext.storage.session.get(SESSION_ITEM_KEY);
    if (stored?.[SESSION_ITEM_KEY]?.id) {
      last = stored[SESSION_ITEM_KEY];
    }
  } catch {
    // Ignore unavailable session storage.
  }
}

async function prepare(payload) {
  let failure = new Error('未找到可读取的图片。');
  for (const url of payload.candidates) {
    try {
      const image = await asPng(await imageBlob(url));
      last = { ...payload, ...image, id: crypto.randomUUID(), imageUrl: url, copied: false };
      await saveSessionSnapshot(last);
      return;
    } catch (error) {
      failure = error;
    }
  }
  throw failure;
}

function summary() {
  if (!last) return null;
  const { preview, width, height, sourceUrl, sourceKind, pageUrl, title, copied, imageUrl, id } = last;
  return { preview, width, height, sourceUrl, sourceKind, pageUrl, title, copied, imageUrl, id };
}

async function updateSource(value, expectedId) {
  await hydrateFromSession();
  if (!last) throw new Error('请先在网页图片上右键复制。');
  if (expectedId !== last.id) throw new Error('图片已更新，请重新打开扩展后操作。');
  if (value && value !== last.sourceUrl) {
    const source = webUrl(value);
    if (!source) throw new Error('请输入完整的 HTTP 或 HTTPS 网页链接。');
    last.sourceUrl = source;
    last.sourceKind = '手动设置的出处';
    last.copied = false;
    await saveSessionSnapshot(last);
  }
}

function release(url) {
  if (downloads.delete(url)) URL.revokeObjectURL(url);
}

export async function handleProcessorMessage(message) {
  if (message.type === 'PREPARE') {
    await prepare(message.payload);
    try {
      await writeImageWithSource(last, last.png);
      last.copied = true;
      await saveSessionSnapshot(last);
      return { ok: true, item: summary() };
    } catch (error) {
      return { ok: false, prepared: true, error: error.message, item: summary() };
    }
  }
  if (message.type === 'GET_PREVIEW') {
    await hydrateFromSession();
    return { ok: true, item: summary() };
  }
  if (message.type === 'GET_DATA') {
    await updateSource(message.sourceUrl, message.itemId);
    const { dataUrl, sourceUrl, title, width, height, id } = last;
    return { ok: true, item: { dataUrl, sourceUrl, title, width, height, id } };
  }
  if (message.type === 'MARK_COPIED') {
    await hydrateFromSession();
    if (!last || last.id !== message.itemId) return { ok: false, error: '图片已更新，请重新复制。' };
    last.copied = true;
    await saveSessionSnapshot(last);
    return { ok: true };
  }
  if (message.type === 'DOWNLOAD') {
    await updateSource(message.sourceUrl, message.itemId);
    const format = message.format === 'png' ? 'png' : 'html';
    const pngBlob = format === 'png' ? (last.png || dataUrlToBlob(last.dataUrl)) : null;
    const blob = format === 'png' ? pngBlob : new Blob([offlineHtml(last)], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    downloads.add(url);
    setTimeout(() => release(url), 5 * 60_000);
    return { ok: true, url, filename: filename(last.title, format) };
  }
  if (message.type === 'RELEASE_DOWNLOAD') {
    release(message.url);
    return { ok: true };
  }
  if (message.type === 'CLEAR') {
    last = null;
    await saveSessionSnapshot(null);
    return { ok: true };
  }
  throw new Error('未知操作。');
}
