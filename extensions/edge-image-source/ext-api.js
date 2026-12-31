export const ext = globalThis.browser ?? globalThis.chrome;
export const hasOffscreenApi = typeof ext?.offscreen?.createDocument === 'function';
export const HOST_ORIGINS = ['http://*/*', 'https://*/*'];

export function removeAllContextMenus() {
  if (typeof globalThis.browser !== 'undefined') {
    return globalThis.browser.contextMenus.removeAll();
  }
  return new Promise(resolve => {
    ext.contextMenus.removeAll(() => resolve());
  });
}

export async function hasHostPermissions() {
  if (!ext?.permissions?.contains) return true;
  try {
    return await ext.permissions.contains({ origins: HOST_ORIGINS });
  } catch {
    return true;
  }
}
