// Scramjet's worker opens the "$scramjet" IndexedDB and never closes it. If
// the worker starts before the page's ScramjetController.init() has created
// the object stores, the DB is left empty and the page has to delete and
// recreate it; that delete would block forever on our open connections, so
// release them whenever another context asks for a version change.
const nativeIdbOpen = IDBFactory.prototype.open;
IDBFactory.prototype.open = function (...args) {
  const req = nativeIdbOpen.apply(this, args);
  req.addEventListener("success", () => {
    const db = req.result;
    db.addEventListener("versionchange", () => db.close());
  });
  return req;
};

importScripts("/scram/scramjet.all.js");

const { ScramjetServiceWorker } = $scramjetLoadWorker();
const scramjet = new ScramjetServiceWorker();

// When a controlled page calls ScramjetController.init()/modifyConfig(), it
// posts the config here and scramjet assigns it to `scramjet.config` without
// applying it internally (codec, etc.), so the next fetch crashes with
// "Cannot read properties of undefined (reading 'prefix')". The page has
// already saved that config to IndexedDB, so drop it and let loadConfig()
// read and apply it properly on the next request. (This listener runs after
// scramjet's own, which was registered in its constructor.)
self.addEventListener("message", ({ data }) => {
  if (data && data.scramjet$type === "loadConfig") scramjet.config = undefined;
});

const SCRAMJET_PREFIX = "/scramjet/";
const SCRAMJET_WASM_PATH = "/scram/scramjet.wasm.wasm";

const ISOLATION_HEADERS = {
  "Cross-Origin-Embedder-Policy": "credentialless",
  "Cross-Origin-Resource-Policy": "cross-origin",
};

function errorPage(title, message, status = 502) {
  return new Response(
    `<!DOCTYPE html>
<html><head><title>${title}</title>
<style>body{font-family:sans-serif;background:#0b1e3d;color:#c5d8f0;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;flex-direction:column;gap:12px;text-align:center;padding:0 20px}
h2{color:#6cb4f0;}a{color:#3a8fe0;}</style></head>
<body><h2>☁️ ${title}</h2><p>${message}</p>
<a href="/browse.html" target="_top">← Back to the browser</a></body></html>`,
    {
      status,
      headers: { "Content-Type": "text/html", ...ISOLATION_HEADERS },
    },
  );
}

// Only requests under the scramjet prefix (plus scramjet's wasm, which the
// worker serves itself) belong to the proxy. Everything else, including the
// site's own pages, APIs, socket.io, /baremux/ and /libcurl/, goes straight
// to the network untouched.
function isProxyRequest(url) {
  return (
    url.origin === self.location.origin &&
    (url.pathname.startsWith(SCRAMJET_PREFIX) ||
      url.pathname === SCRAMJET_WASM_PATH)
  );
}

async function handleRequest(event) {
  // The config is written to IndexedDB by ScramjetController.init() on the
  // page (browse.html / mog.html); loadConfig() reads it from there.
  try {
    await scramjet.loadConfig();
  } catch (err) {
    console.error("Scramjet config load error:", err);
  }

  if (!scramjet.config) {
    return errorPage(
      "Proxy not initialised",
      "The proxy configuration hasn't been saved yet. Open the browser page again and retry.",
      503,
    );
  }

  if (!scramjet.route(event)) return fetch(event.request);

  try {
    const res = await scramjet.fetch(event);
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(ISOLATION_HEADERS)) headers.set(k, v);
    return new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers,
    });
  } catch (err) {
    console.error("Scramjet fetch error:", err);
    return errorPage(
      "Proxy error",
      "The page couldn't be loaded through the proxy. Reload and try again.",
    );
  }
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (!isProxyRequest(url)) return; // let the browser handle it normally
  event.respondWith(handleRequest(event));
});

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
