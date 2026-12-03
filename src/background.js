if (typeof importScripts === "function") importScripts("stores.js");

(() => {
  const menuId = "slme-block-store";
  const cacheKey = "sellerLookupCache";
  const week = 7 * 24 * 60 * 60 * 1000;
  let mutations = Promise.resolve();
  let menuUpdates = Promise.resolve();
  const work = new Map();
  let running = 0;

  // Serialize list and cache writes from concurrent tabs and the popup.
  function write(operation) {
    const result = mutations.then(operation);
    mutations = result.catch(() => {});
    return result;
  }
  function call(object, method, ...args) {
    return new Promise((resolve, reject) =>
      object[method](...args, (value) => {
        if (chrome.runtime.lastError)
          reject(new Error(chrome.runtime.lastError.message));
        else resolve(value);
      }),
    );
  }
  const local = chrome.storage.local;
  async function active() {
    const [device, synced] = await Promise.all([
      call(local, "get", "storeBlockingEnabled"),
      call(chrome.storage.sync, "get", "pluginEnabled"),
    ]);
    return (
      device.storeBlockingEnabled === true && synced.pluginEnabled !== false
    );
  }
  function updateMenu() {
    menuUpdates = menuUpdates
      .catch(() => {})
      .then(async () => {
        await call(chrome.contextMenus, "removeAll");
        if (!(await active())) return;
        const paths = [
          "p/*",
          "s/*",
          ...Array.from({ length: 9 }, (_, i) => "stores/" + (i + 1) + "*"),
        ];
        await call(chrome.contextMenus, "create", {
          id: menuId,
          title: "Block this store",
          contexts: ["link"],
          documentUrlPatterns: ["*://marketplace.secondlife.com/*"],
          targetUrlPatterns: paths.flatMap((p) => [
            "*://marketplace.secondlife.com/" + p,
            "*://marketplace.secondlife.com/*/" + p,
          ]),
        });
      })
      .catch((error) =>
        console.warn("Could not update the store menu:", error.message),
      );
  }
  chrome.runtime.onInstalled.addListener(updateMenu);
  chrome.runtime.onStartup.addListener(updateMenu);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (
      (area === "local" && changes.storeBlockingEnabled) ||
      (area === "sync" && changes.pluginEnabled)
    )
      updateMenu();
  });
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (
      info.menuItemId === menuId &&
      tab?.id != null &&
      slmeStores.marketplaceUrl(info.pageUrl)
    ) {
      call(
        chrome.tabs,
        "sendMessage",
        tab.id,
        { type: "store-menu", url: info.linkUrl },
        { frameId: info.frameId || 0 },
      ).catch(() => {});
    }
  });

  async function remember(url, store) {
    await write(async () => {
      const cache = (await call(local, "get", cacheKey))[cacheKey] || {};
      cache[url] = { store, expires: Date.now() + week };
      const current = Object.entries(cache)
        .filter(([, v]) => v.expires > Date.now())
        .sort((a, b) => b[1].expires - a[1].expires)
        .slice(0, 512);
      await call(local, "set", { [cacheKey]: Object.fromEntries(current) });
    });
  }
  async function lookup(job) {
    if (!(await active())) return null;
    const cached = (await call(local, "get", cacheKey))[cacheKey]?.[job.url];
    if (cached?.expires > Date.now()) return cached.store;
    for (const [tabId, explicit] of job.tabs) {
      try {
        const store = await call(
          chrome.tabs,
          "sendMessage",
          tabId,
          { type: "read-public-seller", url: job.url, explicit },
          { frameId: 0 },
        );
        if (store && /^[1-9]\d*$/.test(store.id)) {
          await remember(job.url, store);
          return store;
        }
      } catch {
        /* A tab may have closed or navigated. Try another requester. */
      }
    }
    return null;
  }
  function pump() {
    while (running < 2) {
      const job = [...work.values()]
        .filter((item) => !item.started)
        .sort((a, b) => b.priority - a.priority)[0];
      if (!job) return;
      job.started = true;
      running++;
      lookup(job)
        .then(job.resolve, job.reject)
        .finally(() => {
          work.delete(job.url);
          running--;
          pump();
        });
    }
  }
  function resolveSeller(msg, tabId) {
    const url = slmeStores.productUrl(msg.url);
    if (!url || tabId == null) return null;
    let job = work.get(url);
    if (!job) {
      job = { url, tabs: new Map(), priority: 0 };
      job.result = new Promise((resolve, reject) =>
        Object.assign(job, { resolve, reject }),
      );
      work.set(url, job);
    }
    job.tabs.set(tabId, job.tabs.get(tabId) || msg.explicit === true);
    job.priority = Math.max(
      job.priority,
      msg.explicit ? 2 : msg.visible ? 1 : 0,
    );
    pump();
    return job.result;
  }
  async function changeStore(msg, sender) {
    if (!/^[1-9]\d*$/.test(msg.id))
      throw new Error("Invalid Marketplace store ID.");
    if (
      slmeStores.marketplaceUrl(sender.url) &&
      msg.type === "block-store" &&
      !(await active())
    )
      throw new Error("Store blocking is paused.");
    const key = slmeStores.prefix + msg.id;
    return write(async () => {
      const prior = (await call(local, "get", key))[key];
      if (msg.type === "unblock-store") {
        if (!msg.revision || prior?.revision === msg.revision)
          await call(local, "remove", key);
        return;
      }
      if (prior) return { added: false, store: prior };
      const store = {
        id: msg.id,
        name: String(msg.name || "")
          .trim()
          .slice(0, 120),
        revision: crypto.randomUUID(),
      };
      await call(local, "set", { [key]: store });
      return { added: true, store };
    });
  }
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    let result;
    if (msg.type === "lookup-store")
      result = resolveSeller(msg, sender.tab?.id);
    else if (msg.type === "block-store" || msg.type === "unblock-store")
      result = changeStore(msg, sender);
    else return false;
    Promise.resolve(result).then(
      (value) => reply({ ok: true, value }),
      (err) => reply({ ok: false, error: err.message }),
    );
    return true;
  });
})();
