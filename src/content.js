(() => {
  const filterParameters = {
    filterCopy: "copy_permission",
    filterModify: "modify_permission",
    filterTransfer: "transfer_permission",
    filterLimitedQuantities: "no_limited_quantities",
    filterDemoItems: "no_demos",
  };
  const searchPath = /^(?:\/[a-z]{2}-[A-Z]{2})?\/products\/search\/?$/;
  const storePath = /^(?:\/[a-z]{2}-[A-Z]{2})?\/stores\//;
  const homePath = /^\/(?:[a-z]{2}-[A-Z]{2}\/?|)$/;
  const productPath = /^(?:\/[a-z]{2}-[A-Z]{2})?\/(?:p|s)\//;
  const gallerySelector = ".column.gallery-item, .listing-grid .listing-card";
  const editedLinks = new WeakMap();
  const dateFormatter = new Intl.DateTimeFormat(navigator.language, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  let settings;
  let previousLocation;

  function imageDate(url) {
    const timestamp = url && /\?(\d+)$/.exec(url);
    if (!timestamp || Number(timestamp[1]) === 0) return "";
    const date = new Date(Number(timestamp[1]) * 1000);
    return Number.isFinite(date.getTime()) ? dateFormatter.format(date) : "";
  }

  function renderGalleryDates(enabled) {
    if (!enabled) {
      document
        .querySelectorAll(".slme-gallery-date")
        .forEach((line) => line.remove());
      return;
    }
    for (const card of document.querySelectorAll(gallerySelector)) {
      const body = card.querySelector(".listing-card__body, .item-description");
      if (!body) continue;
      const image = card.querySelector(
        ".listing-card__image, a.product-image img",
      );
      const date = imageDate(image?.getAttribute("src"));
      let line = body.querySelector(".slme-gallery-date");
      if (!date) {
        line?.remove();
        continue;
      }
      if (!line) {
        line = document.createElement("p");
        line.className = "small slme-gallery-date";
        body.append(line);
      }
      const text = "Posted on: " + date;
      if (line.textContent !== text) line.textContent = text;
    }
  }

  function renderDetail(kind, anchor, text) {
    let line = document.querySelector(".slme-product-" + kind);
    if (!text || !anchor) {
      line?.remove();
      return anchor;
    }
    if (!line) {
      line = document.createElement("div");
      line.className = "sl-enhancer-detail slme-product-" + kind;
    }
    if (line.textContent !== text) line.textContent = text;
    if (anchor.nextElementSibling !== line) anchor.after(line);
    return line;
  }

  function renderProduct(enabled) {
    const anchor = enabled && document.getElementById("usage-requirements");
    const date =
      anchor &&
      settings.enableProductTimestamp &&
      imageDate(document.querySelector('meta[property="og:image"]')?.content);
    const tags =
      anchor &&
      settings.enableProductTags &&
      document
        .querySelector('meta[name="keywords"]')
        ?.content.split(",")
        .map((tag) => tag.trim())
        .filter(Boolean)
        .join(", ");
    const dateLine = renderDetail("date", anchor, date && "Posted: " + date);
    renderDetail("tags", dateLine, tags && "Tags: " + tags);
  }

  function addFilters(parameters) {
    if (!settings?.pluginEnabled || !settings.enableAdvancedFilters)
      return false;
    let changed = false;
    for (const [setting, name] of Object.entries(filterParameters)) {
      const key = "search[" + name + "]";
      if (settings[setting] && !parameters.has(key)) {
        parameters.append(key, "1");
        changed = true;
      }
    }
    return changed;
  }

  function updateSearchLinks() {
    // Restore precisely the href supplied by the site when a preference is switched off.
    for (const link of document.querySelectorAll(
      'a[href*="products/search"], a[data-slme-filtered]',
    )) {
      const current = link.getAttribute("href");
      const previous = editedLinks.get(link);
      const original =
        previous && current === previous.written ? previous.original : current;
      let next = original;
      if (
        original &&
        settings.pluginEnabled &&
        settings.enableAdvancedFilters
      ) {
        let url;
        try {
          url = new URL(original, document.baseURI);
        } catch {
          continue;
        }
        if (
          url.origin === location.origin &&
          searchPath.test(url.pathname) &&
          addFilters(url.searchParams)
        )
          next = url.href;
      }
      if (next !== current) link.setAttribute("href", next);
      if (next !== original) {
        editedLinks.set(link, { original, written: next });
        link.dataset.slmeFiltered = "";
      } else {
        editedLinks.delete(link);
        delete link.dataset.slmeFiltered;
      }
    }
  }

  let previewTrigger;
  let previousAttributes;
  let previewDialog;

  function openPreview() {
    const trigger = previewTrigger;
    if (!trigger || previewDialog) return;
    const source = trigger.currentSrc || trigger.src;
    const dialog = document.createElement("dialog");
    dialog.className = "slme-image-preview";
    dialog.setAttribute("aria-label", "Product image preview");
    const image = document.createElement("img");
    image.alt = trigger.alt || "Product image";
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "Close";
    close.addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
    // The Marketplace listens for gallery arrow keys on the whole document.
    dialog.addEventListener("keydown", (event) => event.stopPropagation());
    dialog.addEventListener("close", () => {
      dialog.remove();
      if (previewDialog === dialog) previewDialog = null;
    });
    function fit(width, height) {
      if (height)
        dialog.style.setProperty("--slme-image-ratio", String(width / height));
    }
    fit(trigger.naturalWidth, trigger.naturalHeight);
    image.addEventListener("load", () =>
      fit(image.naturalWidth, image.naturalHeight),
    );
    image.src = source;
    dialog.append(close, image);
    document.body.append(dialog);
    previewDialog = dialog;
    trigger.focus({ preventScroll: true });
    dialog.showModal();
    const original = new URL(source);
    if (
      original.origin === "https://slm-assets.secondlife.com" &&
      /^\/assets\/\d+\/(?:lightbox|thumbnail|view_large|view_small|mini)\//.test(
        original.pathname,
      )
    ) {
      original.pathname = original.pathname.replace(
        /^(\/assets\/\d+\/)\w+\//,
        "$1original/",
      );
      const candidate = new Image();
      candidate.onload = () => {
        if (dialog.open && candidate.naturalWidth >= trigger.naturalWidth)
          image.src = original.href;
      };
      candidate.src = original.href;
    }
  }

  function previewKey(event) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!event.repeat) openPreview();
    }
  }

  function renderPreview(enabled) {
    let trigger = enabled
      ? document.querySelector(".listing__image .main-image img")
      : null;
    if (!trigger?.getAttribute("src") || trigger.src.includes("/noimage/"))
      trigger = null;
    if (trigger === previewTrigger) return;
    if (previewDialog?.open) previewDialog.close();
    if (previewTrigger) {
      previewTrigger.removeEventListener("click", openPreview);
      previewTrigger.removeEventListener("keydown", previewKey);
      previewTrigger.classList.remove("slme-enlarge-image");
      for (const [name, value] of previousAttributes) {
        if (value === null) previewTrigger.removeAttribute(name);
        else previewTrigger.setAttribute(name, value);
      }
    }
    previewTrigger = trigger;
    if (!trigger) return;
    const attributes = {
      role: "button",
      tabindex: "0",
      "aria-haspopup": "dialog",
      "aria-label": "Enlarge product image",
    };
    previousAttributes = Object.keys(attributes).map((name) => [
      name,
      trigger.getAttribute(name),
    ]);
    for (const [name, value] of Object.entries(attributes))
      trigger.setAttribute(name, value);
    trigger.classList.add("slme-enlarge-image");
    trigger.addEventListener("click", openPreview);
    trigger.addEventListener("keydown", previewKey);
  }

  function renderPage() {
    const enabled = settings.pluginEnabled;
    const search = searchPath.test(location.pathname);
    const onProduct = enabled && productPath.test(location.pathname);
    renderProduct(onProduct);
    renderPreview(onProduct && settings.enableProductImagePreview);
    renderGalleryDates(
      enabled &&
        ((search && settings.enableSearchTimestamp) ||
          (storePath.test(location.pathname) && settings.enableStoreTimestamp)),
    );
    document.documentElement.classList.toggle(
      "slme-hide-featured",
      enabled &&
        settings.hideFeaturedItemsCategory &&
        (search || homePath.test(location.pathname)),
    );
    document.documentElement.classList.toggle(
      "slme-hide-related",
      onProduct && !settings.showRelatedItems,
    );
    slmeFilter.update(settings);
    updateSearchLinks();
  }

  function applyLocation() {
    previousLocation = location.href;
    const url = new URL(location.href);
    if (searchPath.test(url.pathname) && addFilters(url.searchParams)) {
      // The Marketplace also navigates from mobile controls without submitting a form.
      // Let the server return the actual filtered results for direct and scripted navigation.
      location.replace(url.href);
      return;
    }
    if (settings.pluginEnabled && searchPath.test(url.pathname)) {
      for (const parameter of Object.values(filterParameters)) {
        const key = "search[" + parameter + "]";
        if (!url.searchParams.has(key)) continue;
        for (const box of document.querySelectorAll(
          'input[type="checkbox"][name="' +
            key +
            '"], input[type="checkbox"][name="' +
            parameter +
            '"], #search_' +
            parameter,
        ))
          box.checked = url.searchParams.get(key) === "1";
      }
    }
    renderPage();
  }

  // Keep the native GET submission, validation, submitter and target intact.
  document.addEventListener("formdata", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || form.method !== "get") return;
    const action = new URL(form.action);
    if (action.origin === location.origin && searchPath.test(action.pathname))
      addFilters(event.formData);
  });

  function refreshSettings() {
    chrome.storage.sync.get(Object.keys(slMarketplaceDefaults), (saved) => {
      if (chrome.runtime.lastError) {
        console.error("Failed to load settings:", chrome.runtime.lastError);
        return;
      }
      settings = { ...slMarketplaceDefaults, ...saved };
      applyLocation();
    });
  }

  const style = document.createElement("style");
  style.textContent = `
    .sl-enhancer-detail { max-width: 220px; overflow-wrap: break-word; hyphens: auto; margin-top: 5px; line-height: 1.4; padding: 10px; }
    .listing__image .main-image img.slme-enlarge-image { cursor: zoom-in; }
    .slme-enlarge-image:focus-visible { outline: 3px solid Highlight; outline-offset: 2px; }
    dialog.slme-image-preview { position: fixed; inset: 0; margin: auto; width: fit-content; height: fit-content; max-width: 96vw; max-height: 96dvh; padding: 0; border: 0; border-radius: 6px; background: #171717; color: white; }
    .slme-image-preview::backdrop { background: rgb(0 0 0 / 80%); }
    .slme-image-preview > img { display: block; width: min(94vw, calc((92dvh - 3rem) * var(--slme-image-ratio, 1))); height: auto; max-width: 100%; max-height: calc(92dvh - 3rem); object-fit: contain; }
    .slme-image-preview > button { display: block; margin: 4px 4px 4px auto; padding: 5px 12px; border: 1px solid #888; border-radius: 4px; background: #242424; color: white; cursor: pointer; font: 16px/1.4 system-ui, sans-serif; }
    .slme-hide-featured :is(.featured-carousel, #featured-items, #featured-items-category) { display: none !important; }
  `;
  document.head.append(style);
  // Coalesce site updates and ignore the labels and links we just wrote ourselves.
  new MutationObserver((changes) => {
    if (!settings) return;
    if (previousLocation !== location.href) {
      applyLocation();
      return;
    }
    if (!settings.pluginEnabled) return;
    const relevant = changes.some((change) => {
      if (change.type === "attributes") {
        return (
          change.attributeName !== "href" ||
          change.target.getAttribute("href") !==
            editedLinks.get(change.target)?.written
        );
      }
      return (
        !change.target.closest?.(".slme-gallery-date, .sl-enhancer-detail") &&
        [...change.addedNodes, ...change.removedNodes].some(
          (node) =>
            node.nodeType === Node.ELEMENT_NODE &&
            !node.matches(".slme-gallery-date, .sl-enhancer-detail"),
        )
      );
    });
    if (relevant) renderPage();
  }).observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["src", "href", "content"],
  });
  window.addEventListener("popstate", () => {
    if (settings) applyLocation();
  });
  chrome.storage.onChanged.addListener((_changes, area) => {
    if (area === "sync") refreshSettings();
  });
  refreshSettings();
})();
