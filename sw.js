const CACHE = "nexis-1.1.3-mx851nnv";
const FILES = ["./","assets/fonts/SpiritSerif-Bold.woff","assets/fonts/SpiritSerif-Regular.woff","assets/icon-192.png","assets/icon-512.png","assets/icon.png","assets/logo.svg","index.html","js/api.js","js/app.js","js/appearance.js","js/bot.js","js/call.js","js/dms.js","js/dom.js","js/eclipse-effects.js","js/groups.js","js/icons.js","js/markdown.js","js/nav.js","js/sounds.js","js/state.js","js/theme-effects.js","js/ui.js","js/update.js","js/views/admin.js","js/views/auth.js","js/views/callui.js","js/views/chat.js","js/views/friends.js","js/views/profile.js","js/views/settings.js","js/views/shell.js","js/views/switcher.js","manifest.webmanifest","nexis-web.js","styles/auth.css","styles/base.css","styles/call.css","styles/chat.css","styles/eclipse.css","styles/extras.css","styles/friends.css","styles/overlays.css","styles/shell.css","web-config.js"];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return res; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
