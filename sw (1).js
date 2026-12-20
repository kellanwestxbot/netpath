// NetPath service worker. Bump V whenever you change the CORE list.
const V = "netpath-v3";
const CORE = ["./", "index.html", "icon.svg", "icon-192.png", "icon-512.png", "manifest.webmanifest"];
const sameOrigin = u => new URL(u).origin === location.origin;
const cacheable = r => r && r.ok && r.type === "basic";
const timeout = ms => new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms));

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const c = await caches.open(V);
    // add() one by one: a single missing file must not abort the whole install
    await Promise.allSettled(CORE.map(u => c.add(u)));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== V) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET" || !sameOrigin(r.url)) return; // tutor Worker calls pass straight through

  // Pages: network first with a 3 s cap (flaky mobile data), then cache, then the app shell
  if (r.mode === "navigate") {
    e.respondWith((async () => {
      try {
        const res = await Promise.race([fetch(r), timeout(3000)]);
        if (cacheable(res)) {
          const copy = res.clone();
          e.waitUntil(caches.open(V).then(c => c.put(r, copy)));
        }
        return res;
      } catch (_) {
        return (await caches.match(r, { ignoreSearch: true })) ||
               (await caches.match("index.html")) ||
               Response.error();
      }
    })());
    return;
  }

  // Everything else (icons, lesson JSON): instant from cache, refresh in background
  e.respondWith((async () => {
    const c = await caches.open(V);
    const hit = await c.match(r);
    const net = fetch(r).then(res => { if (cacheable(res)) c.put(r, res.clone()); return res; }).catch(() => null);
    e.waitUntil(net);
    return hit || (await net) || Response.error();
  })());
});
