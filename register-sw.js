"use strict";
const stockSW = "./sw.js";

const swAllowedHostnames = ["localhost", "127.0.0.1"];

async function registerSW() {
  const path = window.location.pathname;
  if (!path.endsWith("/browse.html") && !path.endsWith("/movies.html") && !path.endsWith("/mog.html") && !path.endsWith("/embed.html")) {
    return;
  }

  if (!navigator.serviceWorker) {
    if (
      location.protocol !== "https:" &&
      !swAllowedHostnames.includes(location.hostname)
    )
      throw new Error("Service workers cannot be registered without https.");

    throw new Error("Your browser doesn't support service workers.");
  }

  await navigator.serviceWorker.register(stockSW);
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller) {
    await new Promise(resolve => {
      navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true });
    });
  }
}

/**
 * Runs ScramjetController.init(), repairing the "$scramjet" IndexedDB if it
 * exists without its object stores. That happens when the service worker
 * opens the DB before any page has initialised it (e.g. after a failed init).
 */
async function initScramjet(scramjet) {
  try {
    await scramjet.init();
  } catch (err) {
    if (!err || err.name !== "NotFoundError") throw err;
    console.warn("Scramjet database is missing its stores, recreating it.", err);
    // Make sure the current sw.js (which releases its IDB connections on
    // versionchange) is the active worker, otherwise the delete blocks.
    await registerSW();
    // The failed init() left this page's own connection open, which would
    // also block the delete.
    try {
      scramjet.db?.close();
    } catch {}
    // Queue the delete and the re-open back to back so nothing can recreate
    // an empty DB in between.
    indexedDB.deleteDatabase("$scramjet");
    await scramjet.init();
  }
}

// Expose globally for inline scripts
window.registerSW = registerSW;
window.initScramjet = initScramjet;
