import { ext, hasOffscreenApi, removeAllContextMenus, hasHostPermissions } from './ext-api.js';
import { inspectImage } from './source-reader.js';
import { resolveSource, clipboardHtml } from './core.js';
import { writeInPage } from './clipboard.js';
import { handleProcessorMessage } from './processor.js';

const MENU = 'copy-image-with-source';
let creatingOffscreen;
let queue = Promise.resolve();

async function ensureMenu() {
  await removeAllContextMenus();
  ext.contextMenus.create({ id: MENU, title: '复制图片和原链接', contexts: ['image'] });
}

async function enqueue(task) {
  const prev = queue;
  let release;
  queue = new Promise(resolve => { release = resolve; });
  await prev;
  try {
    await task();
  } catch (error) {
    console.error(error?.message || error);
  } finally {
    release();
  }
}

ext.runtime.onInstalled.addListener(() => {
  (async () => {
    try {
      await ensureMenu();
    } catch (error) {
      console.error(error?.message || error);
    }
  })();
});

ext.runtime.onStartup.addListener(() => {
  (async () => {
    try {
      await status('idle', '在网页图片上右键开始');
    } catch {}
  })();
});

async function hasOffscreen() {
  if (!hasOffscreenApi) return false;
  const documents = await ext.runtime.getContexts?.({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (documents) return documents.length > 0;
  if (typeof clients !== 'undefined') {
    const windows = await clients.matchAll();
    return windows.some(client => client.url === ext.runtime.getURL('offscreen.html'));
  }
  return false;
}

async function ensureOffscreen() {
  if (await hasOffscreen()) return;
  if (!creatingOffscreen) {
    creatingOffscreen = (async () => {
      try {
        await ext.offscreen.createDocument({
          url: 'offscreen.html',
          reasons: ['CLIPBOARD', 'BLOBS'],
          justification: '将用户右键选中的图片转换为 PNG，并连同网页出处写入系统剪贴板。'
        });
      } finally {
        creatingOffscreen = null;
      }
    })();
  }
  await creatingOffscreen;
}

async function runProcessor(type, fields = {}) {
  if (!hasOffscreenApi) {
    return handleProcessorMessage({ type, ...fields });
  }
  await ensureOffscreen();
  return ext.runtime.sendMessage({ target: 'offscreen', type, ...fields });
}

async function hasActiveProcessor() {
  if (!hasOffscreenApi) return true;
  return hasOffscreen();
}

async function status(state, message) {
  await ext.storage.session.set({ state, message });
  await ext.action.setBadgeBackgroundColor({ color: '#1d1d1d' });
  await ext.action.setBadgeText({ text: { busy: '…', copied: '✓', error: '!', ready: '1', idle: '' }[state] });
  await ext.action.setTitle({ title: `图片带出处：${message}` });
}

async function inspect(tabId, info, pixels = false) {
  try {
    const results = await ext.scripting.executeScript({
      target: { tabId, frameIds: [info.frameId || 0] },
      func: inspectImage,
      args: [info, pixels]
    });
    return results[0]?.result || {};
  } catch {
    // Browser-managed image documents may not permit injection; direct fetch still works.
    return {};
  }
}

async function tryOpenPopup() {
  try {
    await ext.action.openPopup?.();
  } catch {
    // Firefox and some Chromium contexts require an active user gesture to open the popup.
  }
}

export async function copyImage(info, tab) {
  await status('busy', '正在读取图片与出处…');
  try {
    const details = await inspect(tab.id, info);
    const source = resolveSource(info, details, tab);
    const payload = {
      ...source,
      title: (details.alt || details.title || tab.title || '图片').slice(0, 200),
      candidates: details.candidates?.length ? details.candidates : [info.srcUrl]
    };
    let result = await runProcessor('PREPARE', { payload });
    if (!result.ok && !result.prepared) {
      const fallback = await inspect(tab.id, info, true);
      if (fallback.pixels) {
        result = await runProcessor('PREPARE', { payload: { ...payload, candidates: [fallback.pixels] } });
      }
    }
    if (!result.ok && !result.prepared && !(await hasHostPermissions())) {
      throw new Error('缺少网页访问权限；请点击扩展图标授权后重试。');
    }
    if (result.prepared) {
      // Async Clipboard on some browser versions rejects an unfocused background/offscreen context.
      // The user's active tab provides focus without an extra copy click.
      try {
        const data = await runProcessor('GET_DATA', { itemId: result.item.id });
        if (data.ok) {
          const [write] = await ext.scripting.executeScript({
            target: { tabId: tab.id, frameIds: [0] },
            func: writeInPage,
            args: [clipboardHtml(data.item), data.item.sourceUrl]
          });
          if (write?.result?.ok) {
            await runProcessor('MARK_COPIED', { itemId: result.item.id });
            result.ok = true;
          }
        }
      } catch {
        // Insecure HTTP and protected pages can still copy from the popup.
      }
    }
    if (result.ok) {
      await status('copied', `已复制图片和原链接 · ${result.item.width} × ${result.item.height}`);
    } else if (result.prepared) {
      await status('ready', '图片已准备好；点击扩展图标，再点“复制图片和原链接”。');
      await tryOpenPopup();
    } else {
      throw new Error(result.error || '无法读取图片。');
    }
  } catch (error) {
    await status('error', error.message || '复制失败，请重试。');
    await tryOpenPopup();
  }
}

ext.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== MENU || !tab?.id) return;
  enqueue(() => copyImage(info, tab));
});

async function handle(message) {
  if (message.type === 'GET_STATE') {
    const state = await ext.storage.session.get(['state', 'message']);
    const preview = await hasActiveProcessor() ? await runProcessor('GET_PREVIEW') : { item: null };
    return { ok: true, ...state, item: preview.item };
  }
  if (message.type === 'GET_DATA') {
    return runProcessor('GET_DATA', { sourceUrl: message.sourceUrl, itemId: message.itemId });
  }
  if (message.type === 'COPIED') {
    const result = await runProcessor('MARK_COPIED', { itemId: message.itemId });
    if (!result.ok) return result;
    await status('copied', '已复制图片和原链接');
    return { ok: true };
  }
  if (message.type === 'DOWNLOAD') {
    const result = await runProcessor('DOWNLOAD', { format: message.format, sourceUrl: message.sourceUrl, itemId: message.itemId });
    if (!result.ok) return result;
    try {
      const id = await ext.downloads.download({ url: result.url, filename: result.filename, saveAs: true });
      await ext.storage.session.set({ [`download_${id}`]: result.url });
      const [download] = await ext.downloads.search({ id });
      if (download?.state !== 'in_progress') await releaseDownload(id);
      return { ok: true };
    } catch (error) {
      await runProcessor('RELEASE_DOWNLOAD', { url: result.url });
      throw error;
    }
  }
  if (message.type === 'CLEAR') {
    if (await hasActiveProcessor()) await runProcessor('CLEAR');
    await status('idle', '在网页图片上右键开始');
    return { ok: true };
  }
  throw new Error('未知操作。');
}

async function releaseDownload(id) {
  const key = `download_${id}`;
  const saved = await ext.storage.session.get(key);
  if (saved[key] && await hasActiveProcessor()) await runProcessor('RELEASE_DOWNLOAD', { url: saved[key] });
  await ext.storage.session.remove(key);
}

ext.downloads.onChanged.addListener(change => {
  if (['complete', 'interrupted'].includes(change.state?.current)) {
    (async () => {
      try {
        await releaseDownload(change.id);
      } catch (error) {
        console.error(error?.message || error);
      }
    })();
  }
});

ext.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.target !== 'background' || sender.id !== ext.runtime.id) return;
  (async () => {
    try {
      reply(await handle(message));
    } catch (error) {
      reply({ ok: false, error: error.message });
    }
  })();
  return true;
});
