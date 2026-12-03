/* Shared by the popup, content scripts and background handler. */
const slmeStores = (() => {
  const origin = "https://marketplace.secondlife.com";
  const prefix = "blockedStore:";
  function marketplaceUrl(value) {
    if (!value) return null;
    try {
      const url = new URL(value, origin);
      return ["https:", "http:"].includes(url.protocol) &&
        url.host === "marketplace.secondlife.com" &&
        !url.username &&
        !url.password
        ? url
        : null;
    } catch {
      return null;
    }
  }
  function path(url) {
    return url.pathname
      .replace(/^\/[a-z]{2}-[A-Z]{2}(?=\/|$)/, "")
      .replace(/\/$/, "");
  }
  function storeId(value) {
    const url = marketplaceUrl(value);
    return url && /^\/stores\/([1-9]\d*)(?:\/search)?$/.exec(path(url))?.[1];
  }
  function productUrl(value) {
    const url = marketplaceUrl(value);
    return url && /^\/(?:p|s)\/[^/]+\/[1-9]\d*$/.test(path(url))
      ? origin + path(url)
      : null;
  }
  function fromLink(link) {
    const id = storeId(link?.href);
    if (!id) return null;
    const label =
      link.querySelector(".store-item")?.textContent ||
      link.querySelector("img")?.alt ||
      link.textContent;
    const name = label.trim().replace(/\s+/g, " ").slice(0, 120);
    return { id, name: /^(?:Visit the store|Store)$/i.test(name) ? "" : name };
  }
  function entries(values) {
    return Object.entries(values).filter(
      ([key, item]) =>
        item && key === prefix + item.id && /^[1-9]\d*$/.test(item.id),
    );
  }
  function send(message) {
    return new Promise((resolve, reject) =>
      chrome.runtime.sendMessage(message, (reply) => {
        if (chrome.runtime.lastError || !reply?.ok)
          reject(
            new Error(
              chrome.runtime.lastError?.message ||
                reply?.error ||
                "The extension could not save this change.",
            ),
          );
        else resolve(reply.value);
      }),
    );
  }
  return {
    origin,
    prefix,
    marketplaceUrl,
    path,
    storeId,
    productUrl,
    fromLink,
    entries,
    send,
  };
})();
