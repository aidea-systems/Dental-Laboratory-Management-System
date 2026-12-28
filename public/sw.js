// The service worker of the installed application (BUILD_PHASES Phase 9).
//
// It does two things and nothing else:
//   1. keeps one page and one icon, so that a person without a connection is told so in
//      Croatian instead of seeing the browser's error;
//   2. shows that page when a page cannot be fetched.
//
// IT NEVER STORES WHAT THE SERVER ANSWERS. No page, no data of a job, no file and no
// picture is kept on the device ("Do not cache job data or files on the device"). Only
// navigations are looked at; every other request goes to the network untouched. A test
// (`components/pwa/assets.test.ts`) fails when this file starts writing to a cache
// anywhere but in `install`.

const CACHE = "shell-v1";
const OFFLINE_PAGE = "/offline.html";
const SHELL = [OFFLINE_PAGE, "/icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      // Nothing of the application's logic lives here, so a new version takes over at once.
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(
    fetch(event.request).catch(async () => {
      const page = await caches.match(OFFLINE_PAGE);
      return page ?? Response.error();
    }),
  );
});
