'use strict';
// Общий слой VK Bridge для наших игр во ВКонтакте: запуск, облачное сохранение
// (VKWebAppStorage, значение до 4096 символов — режем на куски) и реклама VK.
(() => {
  const CHUNK = 4000, MAX_CHUNKS = 40;
  const withTimeout = (p, ms) => Promise.race([p, new Promise((ok) => setTimeout(() => ok(null), ms))]);
  let bridge = null;
  const send = (m, p) => withTimeout(bridge.send(m, p || {}), 6000);

  window.VKG = {
    ready: false,
    async init() {
      bridge = window.vkBridge || null;
      if (!bridge) return false;
      try { const r = await send('VKWebAppInit'); this.ready = !!r; } catch (e) { this.ready = false; }
      if (this.ready) {
        // Заранее подгружаем ролики, чтобы показ был быстрым
        send('VKWebAppCheckNativeAds', { ad_format: 'reward' }).catch(() => {});
        send('VKWebAppCheckNativeAds', { ad_format: 'interstitial' }).catch(() => {});
      }
      return this.ready;
    },
    async load(key) {
      if (!this.ready) return null;
      try {
        const n = await send('VKWebAppStorageGet', { keys: [key + '_n'] });
        const count = n && +((n.keys || [])[0] || {}).value;
        if (!count || count > MAX_CHUNKS) return null;
        const keys = Array.from({ length: count }, (_, i) => key + '_' + i);
        const r = await send('VKWebAppStorageGet', { keys });
        if (!r || !r.keys) return null;
        const map = Object.fromEntries(r.keys.map((k) => [k.key, k.value]));
        return keys.map((k) => map[k] || '').join('');
      } catch (e) { return null; }
    },
    async save(key, text) {
      if (!this.ready) return;
      const parts = [];
      for (let i = 0; i < text.length; i += CHUNK) parts.push(text.slice(i, i + CHUNK));
      if (!parts.length || parts.length > MAX_CHUNKS) return;
      try {
        for (let i = 0; i < parts.length; i++) await send('VKWebAppStorageSet', { key: key + '_' + i, value: parts[i] });
        await send('VKWebAppStorageSet', { key: key + '_n', value: String(parts.length) });
      } catch (e) { /* облако недоступно — остаётся локальное сохранение */ }
    },
    // format: 'reward' | 'interstitial'. Ответ: { ok, unavailable }
    async ad(format) {
      if (!this.ready) return { ok: false, unavailable: true };
      try {
        const r = await withTimeout(bridge.send('VKWebAppShowNativeAds', { ad_format: format }), 90000);
        return { ok: !!(r && r.result), unavailable: !r };
      } catch (e) { return { ok: false, unavailable: true }; }
    },
  };
})();
