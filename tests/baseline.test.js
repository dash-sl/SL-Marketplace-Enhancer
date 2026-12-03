import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Script } from "node:vm";
import { JSDOM } from "jsdom";

const recovered = fileURLToPath(new URL("../src/", import.meta.url));
const { version } = JSON.parse(
  await readFile(new URL("../package.json", import.meta.url), "utf8"),
);
const implementations = [["development", recovered]];
if (process.env.SLME_BASELINE_DIR)
  implementations.push(["original", process.env.SLME_BASELINE_DIR]);
const origin = "https://marketplace.secondlife.com";
const product =
  '<meta property="og:image" content="image.jpg?1700000000"><meta name="keywords" content=" shoes, , mesh "><div id="usage-requirements"></div>';
const gallery =
  '<div class="column gallery-item"><a class="product-image"><img src="photo?1700000000"></a><div class="item-description"></div></div>';
const settle = () => new Promise((resolve) => setImmediate(resolve));

for (const [label, dir] of implementations) {
  async function load(t, entry, path, html, initial = {}, device = {}) {
    const dom = new JSDOM(html, {
      url: origin + path,
      runScripts: "outside-only",
    });
    t.after(() => dom.window.close());
    const { window } = dom;
    const saved = { ...initial };
    const listeners = [];
    const storageChanged = (changes, area) =>
      listeners.forEach((cb) => cb(changes, area));
    window.IntersectionObserver = class {
      constructor(cb) {
        this.cb = cb;
      }
      observe(target) {
        queueMicrotask(() => this.cb([{ isIntersecting: true, target }]));
      }
      unobserve() {}
    };

    window.chrome = {
      runtime: {
        onMessage: { addListener() {} },
        getManifest: () => ({ version: dir === recovered ? version : "1.0.7" }),
      },
      storage: {
        local: {
          get(keys, cb) {
            queueMicrotask(() => cb({ ...device }));
          },
          set(values, cb) {
            Object.assign(device, values);
            queueMicrotask(() => {
              cb?.();
              storageChanged(values, "local");
            });
          },
        },
        sync: {
          get(keys, cb) {
            queueMicrotask(() =>
              cb(
                Object.fromEntries(
                  []
                    .concat(keys)
                    .filter((key) => key in saved)
                    .map((key) => [key, saved[key]]),
                ),
              ),
            );
          },
          set(values, cb) {
            Object.assign(saved, values);
            queueMicrotask(() => {
              cb?.();
              storageChanged({}, "sync");
            });
          },
        },
        onChanged: {
          addListener(cb) {
            listeners.push(cb);
          },
        },
      },
    };
    // Register the popup's listener before dispatching its single DOMContentLoaded event.
    const files =
      dir === recovered
        ? [
            "settings.js",
            "stores.js",
            entry === "content.js" ? "store-filter.js" : "store-options.js",
            entry,
          ]
        : [entry];
    const sources = await Promise.all(
      files.map((file) => readFile(join(dir, file), "utf8")),
    );
    for (const source of sources)
      new Script(source).runInContext(dom.getInternalVMContext());
    if (entry === "options.js")
      window.document.dispatchEvent(new window.Event("DOMContentLoaded"));
    await settle();
    return { window, doc: window.document, saved };
  }

  test(label + " product dates, tags, and saved opt-outs", async (t) => {
    const { doc, window } = await load(t, "content.js", "/p/shoes/42", product);
    const date = new window.Date(1700000000000).toLocaleDateString(
      window.navigator.language,
      { year: "numeric", month: "long", day: "numeric" },
    );
    assert.deepEqual(
      Array.from(
        doc.querySelectorAll(".sl-enhancer-detail"),
        (el) => el.textContent,
      ),
      ["Posted: " + date, "Tags: shoes, mesh"],
    );
    for (const prefs of [
      { pluginEnabled: false },
      { enableProductTimestamp: false, enableProductTags: false },
    ]) {
      const result = await load(t, "content.js", "/p/shoes/42", product, prefs);
      assert.equal(result.doc.querySelector(".sl-enhancer-detail"), null);
    }
    const missing = await load(
      t,
      "content.js",
      "/p/shoes/42",
      '<div id="usage-requirements"></div>',
    );
    assert.equal(missing.doc.querySelector(".sl-enhancer-detail"), null);
  });

  for (const path of [
    "/en-US/products/search?search[copy_permission]=1",
    "/products/search?search[category_id]=4",
    "/stores/123",
  ]) {
    test(label + " gallery " + path, async (t) => {
      const { doc, window } = await load(
        t,
        "content.js",
        path,
        gallery +
          '<div id="featured-items-category"></div><input id="search_copy_permission" type="checkbox">',
        { hideFeaturedItemsCategory: true },
      );
      const date = new window.Date(1700000000000).toLocaleDateString(
        window.navigator.language,
        { year: "numeric", month: "long", day: "numeric" },
      );
      assert.equal(
        doc.querySelector(".item-description p.small")?.textContent,
        "Posted on: " + date,
      );
      assert.equal(
        window.getComputedStyle(doc.getElementById("featured-items-category"))
          .display === "none",
        !path.includes("/stores/"),
      );
      assert.equal(
        doc.getElementById("search_copy_permission").checked,
        path.includes("copy_permission"),
      );
    });
  }

  test(
    label +
      " filters, existing parameters, store exclusions, dynamic links and home visibility",
    async (t) => {
      const href =
        "/products/search?search[keywords]=shoe&search[copy_permission]=0";
      const { doc, window } = await load(
        t,
        "content.js",
        "/en-US/",
        '<div id="featured-items"></div><a id="regular"></a><a href="/stores/123?search[keywords]=shoe" id="store"></a>',
        {
          hideFeaturedItemsCategory: true,
          enableAdvancedFilters: true,
          filterCopy: true,
          filterModify: true,
          filterTransfer: true,
          filterLimitedQuantities: true,
          filterDemoItems: true,
        },
      );
      assert.equal(
        window.getComputedStyle(doc.getElementById("featured-items")).display,
        "none",
      );
      const link = doc.createElement("a");
      link.href = href;
      doc.body.append(link);
      await settle();
      const params = new URL(link.href).searchParams;
      assert.deepEqual(params.getAll("search[copy_permission]"), ["0"]);
      for (const key of [
        "modify_permission",
        "transfer_permission",
        "no_limited_quantities",
        "no_demos",
      ])
        assert.equal(params.get("search[" + key + "]"), "1");
      assert.equal(
        doc.getElementById("store").getAttribute("href"),
        "/stores/123?search[keywords]=shoe",
      );
    },
  );

  test(
    label + " popup defaults, persistence, tabs and master toggle",
    async (t) => {
      const html = await readFile(join(dir, "popup.html"), "utf8");
      const { window, doc, saved } = await load(
        t,
        "options.js",
        "/popup.html",
        html,
      );
      assert.deepEqual(saved, {
        ...(dir === recovered
          ? { enableProductImagePreview: false, showRelatedItems: true }
          : {}),
        pluginEnabled: true,
        hideFeaturedItemsCategory: false,
        enableProductTimestamp: true,
        enableProductTags: true,
        enableSearchTimestamp: true,
        enableStoreTimestamp: true,
        enableAdvancedFilters: false,
        filterCopy: false,
        filterModify: false,
        filterTransfer: false,
        filterLimitedQuantities: false,
        filterDemoItems: false,
      });
      assert.equal(
        doc.getElementById("versionNumber").textContent,
        "v" + (dir === recovered ? version : "1.0.7"),
      );
      doc.querySelector('[data-tab="search"]').click();
      assert.ok(doc.getElementById("searchTab").classList.contains("active"));
      const filters = doc.getElementById("enableAdvancedFilters");
      filters.checked = true;
      filters.dispatchEvent(new window.Event("change"));
      doc.getElementById("togglePlugin").click();
      await settle();
      assert.equal(saved.pluginEnabled, false);
      assert.equal(saved.enableAdvancedFilters, true);
      assert.equal(
        doc.getElementById("togglePlugin").textContent,
        "Enable Plugin",
      );
      assert.equal(
        doc.getElementById("advancedFiltersContainer").style.display,
        "block",
      );
      const reopened = await load(t, "options.js", "/popup.html", html, {
        ...saved,
        enableProductTimestamp: false,
        unrelatedPreference: 42,
      });
      assert.equal(
        reopened.doc.getElementById("enableProductTimestamp").checked,
        false,
      );
      assert.equal(
        reopened.doc.getElementById("togglePlugin").className,
        "disabled",
      );
      assert.equal(reopened.saved.unrelatedPreference, 42);
    },
  );

  if (dir !== recovered) continue;
  const devicePrefs = () => ({
    storeBlockingEnabled: true,
    "blockedStore:1": { id: "1", name: "One" },
  });
  const tile = (id) =>
    '<article class="listing-card"><a href="/stores/' +
    id +
    '"><span class="store-item">Shop</span></a></article>';
  test("blocked cards reflow, empty sections collapse, and pausing restores original order", async (t) => {
    const html =
      '<main><section class="featured-carousel">' +
      tile(1) +
      '</section><div class="listing-grid">' +
      tile(1) +
      tile(2) +
      '</div><nav id="pagination"></nav></main>';
    const { window, doc } = await load(
      t,
      "content.js",
      "/products/search",
      html,
      {},
      devicePrefs(),
    );
    assert.ok(
      doc
        .querySelector(".featured-carousel")
        .hasAttribute("data-slme-store-hidden"),
    );
    assert.deepEqual(
      [...doc.querySelector(".listing-grid").children].map((el) =>
        el.hasAttribute("data-slme-store-hidden"),
      ),
      [true, false],
    );
    window.chrome.storage.local.set({
      "blockedStore:2": { id: "2", name: "Two" },
    });
    await settle();
    assert.equal(doc.querySelectorAll(".slme-empty-results").length, 1);
    assert.ok(!doc.querySelector("nav").hasAttribute("data-slme-store-hidden"));
    window.chrome.storage.local.set({ storeBlockingEnabled: false });
    await settle();
    assert.equal(
      doc.querySelector("[data-slme-store-hidden], .slme-empty-results"),
      null,
    );
    assert.deepEqual(
      [...doc.querySelectorAll(".listing-grid a")].map((a) => a.pathname),
      ["/stores/1", "/stores/2"],
    );
  });
  test("direct visits have a one-page override and account transactions stay visible", async (t) => {
    const html =
      '<header>Navigation</header><main><div id="merchant-box"><a href="/stores/1">One</a></div>' +
      tile(1) +
      "</main>";
    for (const path of ["/en-US/stores/1", "/p/shoes/42"]) {
      const { doc } = await load(
        t,
        "content.js",
        path,
        html,
        {},
        devicePrefs(),
      );
      assert.ok(
        doc.querySelector("main").hasAttribute("data-slme-store-hidden"),
      );
      assert.ok(
        !doc.querySelector("header").hasAttribute("data-slme-store-hidden"),
      );
      doc.querySelector(".slme-store-notice button").click();
      assert.equal(
        doc.querySelector("main[data-slme-store-hidden],.slme-store-notice"),
        null,
      );
      assert.equal(
        doc
          .querySelector(".listing-card")
          .hasAttribute("data-slme-store-hidden"),
        path.includes("/p/"),
      );
    }
    for (const path of [
      "/cart",
      "/checkout",
      "/orders",
      "/merchants/listings",
      "/stores/1/edit",
      "/favorites",
      "/favorite_stores",
    ]) {
      const { doc } = await load(
        t,
        "content.js",
        path,
        html,
        {},
        devicePrefs(),
      );
      assert.equal(doc.querySelector("[data-slme-store-hidden]"), null);
    }
  });
  test("Related Items follows its own switch", async (t) => {
    const page = await load(
      t,
      "content.js",
      "/s/boots/4",
      '<main><section class="listing__related"></section></main>',
      { showRelatedItems: false },
    );
    assert.ok(page.doc.documentElement.classList.contains("slme-hide-related"));
    page.window.chrome.storage.sync.set({ pluginEnabled: false });
    await settle();
    assert.ok(
      !page.doc.documentElement.classList.contains("slme-hide-related"),
    );
  });

  test("image previews follow the main photo and load originals only on demand", async (t) => {
    const asset = "https://slm-assets.secondlife.com/assets/42/";
    const gallery =
      '<section class="listing__image"><div class="main-image"><img alt="Shoes" src="' +
      asset +
      'lightbox/first.jpg?123"></div><div id="image-thumbnails"><img></div></section>';
    const { window, doc } = await load(t, "content.js", "/p/shoes/42", gallery);
    // jsdom does not implement native modal dialogs or image loading.
    window.HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    window.HTMLDialogElement.prototype.close = function () {
      this.open = false;
      this.dispatchEvent(new window.Event("close"));
    };
    const requests = [];
    window.Image = class {
      constructor() {
        requests.push(this);
      }
    };
    const main = doc.querySelector(".main-image img");
    main.click();
    assert.equal(doc.querySelector("dialog"), null);
    window.chrome.storage.sync.set({ enableProductImagePreview: true });
    await settle();
    doc.querySelector("#image-thumbnails img").click();
    main.src = asset + "lightbox/second.jpg?456";
    await settle();
    assert.equal(requests.length, 0);
    assert.equal(doc.querySelector("dialog"), null);
    main.click();
    const dialog = doc.querySelector("dialog");
    assert.ok(dialog.open);
    assert.equal(dialog.querySelector("img").src, main.src);
    assert.equal(requests[0].src, asset + "original/second.jpg?456");
    // A missing original leaves the displayed image in place; a successful load upgrades it.
    requests[0].naturalWidth = 1200;
    requests[0].onload();
    assert.equal(dialog.querySelector("img").src, requests[0].src);
    window.chrome.storage.sync.set({
      enableProductImagePreview: false,
      showRelatedItems: true,
    });
    await settle();
    assert.equal(doc.querySelector("dialog"), null);
    assert.equal(main.getAttribute("role"), null);
    assert.equal(main.getAttribute("tabindex"), null);
    main.click();
    assert.equal(requests.length, 1);
    const search = await load(t, "content.js", "/products/search", gallery, {
      enableProductImagePreview: true,
    });
    assert.equal(search.doc.querySelector(".slme-enlarge-image"), null);
  });

  test("current listing cards, lazy-loaded dates, and live preference changes", async (t) => {
    const card =
      '<article class="listing-card"><img class="listing-card__image"><div class="listing-card__body"></div></article>';
    const { window, doc } = await load(
      t,
      "content.js",
      "/products/search",
      '<section class="featured-carousel"></section><div class="listing-grid">' +
        card +
        "</div>",
      { hideFeaturedItemsCategory: true },
    );
    const img = doc.querySelector("img");
    img.src = "/shoe.jpg?1700000000";
    doc
      .querySelector(".listing-grid")
      .insertAdjacentHTML(
        "beforeend",
        card.replace(
          'class="listing-card__image"',
          'class="listing-card__image" src="/boot.jpg?1700000000"',
        ),
      );
    await settle();
    assert.equal(doc.querySelectorAll(".slme-gallery-date").length, 2);
    const old = doc.querySelector(".slme-gallery-date").textContent;
    img.src = "/shoe.jpg?1600000000";
    await settle();
    assert.notEqual(doc.querySelector(".slme-gallery-date").textContent, old);
    assert.equal(doc.querySelectorAll(".slme-gallery-date").length, 2);
    img.src = "/no-image.png";
    await settle();
    assert.equal(doc.querySelectorAll(".slme-gallery-date").length, 1);
    const featured = doc.querySelector(".featured-carousel");
    assert.equal(window.getComputedStyle(featured).display, "none");
    window.chrome.storage.sync.set({ pluginEnabled: false });
    await settle();
    assert.equal(doc.querySelector(".slme-gallery-date"), null);
    assert.notEqual(window.getComputedStyle(featured).display, "none");
    window.chrome.storage.sync.set({
      pluginEnabled: true,
      enableSearchTimestamp: false,
    });
    await settle();
    assert.equal(doc.querySelector(".slme-gallery-date"), null);
    window.chrome.storage.sync.set({ enableSearchTimestamp: true });
    await settle();
    assert.equal(doc.querySelectorAll(".slme-gallery-date").length, 1);
  });

  test("product settings remove and restore only the associated detail", async (t) => {
    const { window, doc } = await load(
      t,
      "content.js",
      "/en-US/p/shoes/42",
      product,
    );
    window.chrome.storage.sync.set({ enableProductTimestamp: false });
    await settle();
    assert.deepEqual(
      [...doc.querySelectorAll(".sl-enhancer-detail")].map(
        (el) => el.textContent,
      ),
      ["Tags: shoes, mesh"],
    );
    window.chrome.storage.sync.set({ enableProductTags: false });
    await settle();
    assert.equal(doc.querySelector(".sl-enhancer-detail"), null);
    window.chrome.storage.sync.set({
      enableProductTimestamp: true,
      enableProductTags: true,
    });
    await settle();
    assert.equal(doc.querySelectorAll(".sl-enhancer-detail").length, 2);
  });

  test("search defaults follow native forms and restore the site's original links", async (t) => {
    const original = "/products/search?search[no_demos]=0&page=2";
    const { doc, window } = await load(
      t,
      "content.js",
      "/",
      '<a id="local" href="' +
        original +
        '"></a><a id="other" href="https://example.org/products/search"></a><section class="featured-carousel"></section>',
      {
        hideFeaturedItemsCategory: true,
        enableAdvancedFilters: true,
        filterCopy: true,
        filterDemoItems: true,
      },
    );
    assert.equal(
      window.getComputedStyle(doc.querySelector("section")).display,
      "none",
    );
    const link = doc.getElementById("local");
    assert.equal(
      new URL(link.href).searchParams.get("search[copy_permission]"),
      "1",
    );
    assert.equal(new URL(link.href).searchParams.get("search[no_demos]"), "0");
    assert.equal(
      doc.getElementById("other").href,
      "https://example.org/products/search",
    );
    for (const [path, method, expected] of [
      ["/de-DE/products/search", "get", true],
      ["/stores/123/search", "get", false],
      ["/products/search", "post", false],
      ["https://example.org/products/search", "get", false],
    ]) {
      const form = doc.createElement("form");
      form.action = path;
      form.method = method;
      doc.body.append(form);
      const data = new window.FormData(form);
      data.set("search[no_demos]", "0");
      const event = new window.Event("formdata", { bubbles: true });
      Object.defineProperty(event, "formData", { value: data });
      form.dispatchEvent(event);
      assert.equal(data.has("search[copy_permission]"), expected);
      assert.equal(data.get("search[no_demos]"), "0");
    }
    window.chrome.storage.sync.set({ filterCopy: false });
    await settle();
    assert.equal(link.getAttribute("href"), original);
    link.setAttribute("href", "/products/search?page=3");
    await settle();
    assert.equal(new URL(link.href).searchParams.get("search[no_demos]"), "1");
    window.chrome.storage.sync.set({ pluginEnabled: false });
    await settle();
    assert.equal(link.getAttribute("href"), "/products/search?page=3");
  });
}
