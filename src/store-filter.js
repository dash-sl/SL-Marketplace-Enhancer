const slmeFilter = (() => {
  const ordinaryCards =
    ".listing-card, .gallery-item, .related-item, .result-row";
  const hiddenAttr = "data-slme-store-hidden";
  const blocked = new Map();
  const learned = new Map();
  const pending = new Set();
  const readers = new Map();
  const observed = new Set();
  const near = new WeakSet();
  let needed = new Set();
  let wasFiltering = false;
  let deviceEnabled = false,
    pluginEnabled = false,
    showRelated = true,
    route = "",
    shownOnce = null;
  let lastContext = null,
    scheduled = false,
    notice = null,
    toast = null;
  const intersection = new IntersectionObserver(
    (entries) => {
      for (const entry of entries)
        if (entry.isIntersecting) near.add(entry.target);
      schedule();
    },
    { rootMargin: "200px" },
  );

  function schedule() {
    if (!scheduled) {
      scheduled = true;
      queueMicrotask(() => {
        scheduled = false;
        render();
      });
    }
  }
  function sellerIn(container) {
    if (!container) return null;
    const link = container.querySelector(
      'a.merchant-photo[href], a:has(.store-item), a[href*="/stores/"]:has(img[title])',
    );
    const preferred = slmeStores.fromLink(link);
    if (preferred) return preferred;
    for (const other of container.querySelectorAll('a[href*="/stores/"]')) {
      const store = slmeStores.fromLink(other);
      if (store) return store;
    }
    return null;
  }
  function productIn(card) {
    const link = card.querySelector('a[href*="/s/"], a[href*="/p/"]');
    return slmeStores.productUrl(link?.href);
  }
  function label(store) {
    return store.name
      ? store.name + " (#" + store.id + ")"
      : "Store #" + store.id;
  }
  function button(text, action) {
    const el = document.createElement("button");
    el.type = "button";
    el.textContent = text;
    el.addEventListener("click", action);
    return el;
  }
  function feedback(text, action) {
    toast?.remove();
    const el = document.createElement("div");
    el.className = "slme-store-toast";
    el.setAttribute("role", "status");
    el.append(text);
    if (action) el.append(button("Undo", action));
    el.append(button("Dismiss", () => el.remove()));
    document.body.append(el);
    toast = el;
  }
  async function unblock(store, revision) {
    try {
      await slmeStores.send({ type: "unblock-store", id: store.id, revision });
      toast?.remove();
    } catch (error) {
      feedback(error.message);
    }
  }
  function directNotice(main, store) {
    if (
      notice?.previousElementSibling === main &&
      notice.dataset.store === store.id
    )
      return;
    notice?.remove();
    notice = document.createElement("section");
    notice.className = "slme-store-notice";
    notice.dataset.store = store.id;
    notice.setAttribute("aria-labelledby", "slme-blocked-store-title");

    const status = document.createElement("p");
    status.className = "slme-blocked-status";
    status.textContent = store.name
      ? "Blocked store · #" + store.id
      : "Blocked store";
    const title = document.createElement("h1");
    title.id = "slme-blocked-store-title";
    title.textContent = store.name || "Store #" + store.id;
    const description = document.createElement("p");
    description.textContent =
      "Show this page for one visit or remove the store from your blocked list.";
    const actions = document.createElement("div");
    actions.className = "slme-blocked-actions";
    actions.append(
      button("Show once", () => {
        shownOnce = store.id;
        render();
      }),
      button("Unblock store", () => unblock(store)),
    );
    notice.append(status, title, description, actions);
    main.after(notice);
  }
  function hidden(el, yes) {
    if (el.hasAttribute(hiddenAttr) !== yes)
      el.toggleAttribute(hiddenAttr, yes);
  }

  function loadSeller(url, visible) {
    if (pending.has(url)) return;
    pending.add(url);
    slmeStores
      .send({ type: "lookup-store", url, visible })
      .then((store) => {
        if (needed.has(url))
          learned.set(url, {
            store,
            until: Date.now() + (store ? 3600000 : 60000),
          });
      })
      .catch(() => {
        if (needed.has(url))
          learned.set(url, { store: null, until: Date.now() + 60000 });
      })
      .finally(() => {
        pending.delete(url);
        schedule();
      });
  }
  function render() {
    const path = slmeStores.path(location);
    const product = slmeStores.productUrl(location.href);
    const directId = slmeStores.storeId(location.href);
    const discovery =
      path === "" ||
      path === "/products/search" ||
      path === "/stores/store_name_search";
    const on =
      pluginEnabled &&
      deviceEnabled &&
      blocked.size > 0 &&
      (discovery || product || directId);
    if (route !== location.href) {
      shownOnce = null;
      route = location.href;
      lastContext = null;
    }
    if (shownOnce && !blocked.has(shownOnce)) shownOnce = null;
    if (!on && !wasFiltering && !readers.size) return;
    wasFiltering = Boolean(on);
    const main = document.querySelector(
      "main.layout__main, #main-content, main",
    );
    const direct =
      on &&
      (directId ||
        (product &&
          sellerIn(document.querySelector("#merchant-box, .section__merchant"))
            ?.id));
    const wall = !!(
      direct &&
      main &&
      blocked.has(direct) &&
      shownOnce !== direct
    );
    const hide = new Set();
    const groups = new Map();
    const watching = new Set();
    const requests = new Map();
    needed = new Set();
    if (wall) {
      document.querySelector("dialog.slme-image-preview[open]")?.close();
      hide.add(main);
      directNotice(main, blocked.get(direct));
    } else {
      notice?.remove();
      notice = null;
    }
    if (on && main && !wall) {
      for (const card of main.querySelectorAll(ordinaryCards)) {
        const optional = card.closest(
          ".featured-carousel, .home-trending, .listing__related, #product-related-items",
        );
        if (
          (!showRelated &&
            card.closest(".listing__related, #product-related-items")) ||
          (document.documentElement.classList.contains("slme-hide-featured") &&
            card.closest(".featured-carousel"))
        )
          continue;
        const owner = sellerIn(card);
        const url = productIn(card);
        if (!owner && !url) continue;
        let id = owner?.id;
        if (!id && url) {
          const cached = learned.get(url);
          needed.add(url);
          if (cached?.until > Date.now()) id = cached.store?.id;
          else {
            watching.add(card);
            if (!observed.has(card)) intersection.observe(card);
            if (near.has(card)) requests.set(url, true);
          }
        }
        const viewingThisStore = directId === id && shownOnce === id;
        const concealed = !!(id && blocked.has(id) && !viewingThisStore);
        if (concealed) hide.add(card);
        const group =
          optional?.closest(".listing__related") ||
          optional ||
          card.closest(".listing-grid,.gallery-item-container") ||
          card.parentElement;
        if (group) {
          const summary = groups.get(group) || {
            count: 0,
            hidden: 0,
            optional: !!optional,
          };
          summary.count++;
          if (concealed) summary.hidden++;
          groups.set(group, summary);
        }
      }
    }
    for (const card of observed)
      if (!watching.has(card)) intersection.unobserve(card);
    observed.clear();
    for (const card of watching) observed.add(card);
    const empty = new Set();
    for (const [group, summary] of groups)
      if (summary.count === summary.hidden) {
        if (summary.optional) hide.add(group);
        else empty.add(group);
      }
    for (const node of document.querySelectorAll("[" + hiddenAttr + "]"))
      if (!hide.has(node)) hidden(node, false);
    for (const node of hide) hidden(node, true);
    for (const el of document.querySelectorAll(".slme-empty-results"))
      if (!empty.has(el.nextElementSibling)) el.remove();
    for (const group of empty)
      if (
        !group.previousElementSibling?.classList.contains("slme-empty-results")
      ) {
        const p = document.createElement("p");
        p.className = "slme-empty-results";
        p.textContent = "All items here are from blocked stores.";
        group.before(p);
      }
    for (const [url, visible] of requests) loadSeller(url, visible);
    for (const [reader, task] of readers) {
      if (
        !pluginEnabled ||
        !deviceEnabled ||
        (!task.explicit && !needed.has(task.url))
      )
        reader.abort();
    }
    if (!on) {
      learned.clear();
    }
  }

  async function readPublicSeller(url, explicit) {
    if (
      !pluginEnabled ||
      !deviceEnabled ||
      (!explicit && (!blocked.size || !needed.has(url))) ||
      slmeStores.productUrl(url) !== url
    )
      return null;
    const controller = new AbortController();
    readers.set(controller, { url, explicit });
    const timeout = setTimeout(() => controller.abort(), 9000);
    try {
      // Keep requests on this Marketplace origin, with no account credentials.
      const target = new URL(url);
      target.protocol = location.protocol;
      const response = await fetch(target, {
        credentials: "omit",
        mode: "same-origin",
        referrerPolicy: "no-referrer",
        headers: { Accept: "text/html" },
        signal: controller.signal,
      });
      if (!response.ok || !slmeStores.productUrl(response.url)) return null;
      const doc = new DOMParser().parseFromString(
        await response.text(),
        "text/html",
      );
      // Relative hrefs in the parsed document need a Marketplace base.
      const base = doc.createElement("base");
      base.href = response.url;
      doc.head.prepend(base);
      return sellerIn(doc.querySelector("#merchant-box, .section__merchant"));
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
      readers.delete(controller);
    }
  }
  document.addEventListener(
    "contextmenu",
    (event) => {
      const link = event.target.closest?.("a[href]");
      lastContext = link
        ? { href: link.href, card: link.closest(ordinaryCards) }
        : null;
    },
    true,
  );
  async function handleMenu(url) {
    if (!deviceEnabled || !pluginEnabled) return;
    const link = [...document.querySelectorAll('a[href*="/stores/"]')].find(
      (a) => a.href === url,
    );
    const id = slmeStores.storeId(url);
    let store = id ? slmeStores.fromLink(link) || { id, name: "" } : null;
    const product = slmeStores.productUrl(url);
    if (!store && product) {
      if (lastContext?.href === url && lastContext.card?.isConnected)
        store = sellerIn(lastContext.card);
      if (!store)
        store = await slmeStores.send({
          type: "lookup-store",
          url: product,
          explicit: true,
        });
    }
    if (!store) {
      feedback("Could not identify the store for this link.");
      return;
    }
    const result = await slmeStores.send({
      type: "block-store",
      id: store.id,
      name: store.name,
    });
    feedback(
      label(result.store) +
        (result.added ? " blocked." : " is already blocked."),
      result.added ? () => unblock(store, result.store.revision) : null,
    );
  }
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg.type === "read-public-seller") {
      readPublicSeller(msg.url, msg.explicit).then(reply);
      return true;
    }
    if (msg.type === "store-menu") {
      handleMenu(msg.url).catch((error) => feedback(error.message));
      reply(true);
    }
    return false;
  });
  function readList() {
    chrome.storage.local.get(null, (values) => {
      if (chrome.runtime.lastError) return;
      deviceEnabled = values.storeBlockingEnabled === true;
      blocked.clear();
      for (const [, store] of slmeStores.entries(values))
        blocked.set(store.id, store);
      schedule();
    });
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (
      area === "local" &&
      Object.keys(changes).some(
        (k) => k === "storeBlockingEnabled" || k.startsWith(slmeStores.prefix),
      )
    )
      readList();
  });
  readList();
  return {
    update(settings) {
      pluginEnabled = settings.pluginEnabled;
      showRelated = settings.showRelatedItems;
      schedule();
    },
  };
})();
