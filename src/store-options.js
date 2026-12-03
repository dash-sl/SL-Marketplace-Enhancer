document.addEventListener("DOMContentLoaded", () => {
  const toggle = document.getElementById("storeBlockingEnabled");
  const list = document.getElementById("blockedStores");
  const form = document.getElementById("addStore");
  const input = document.getElementById("storeUrl");
  const status = document.getElementById("storeStatus");
  const manager = document.getElementById("storeManager");
  let pluginEnabled = false;
  function updateVisibility() {
    manager.hidden = !toggle.checked || !pluginEnabled;
    if (manager.hidden) status.textContent = "";
  }
  function readMasterSwitch() {
    chrome.storage.sync.get("pluginEnabled", (values) => {
      if (!chrome.runtime.lastError) {
        pluginEnabled = values.pluginEnabled !== false;
        updateVisibility();
      }
    });
  }
  function refresh() {
    chrome.storage.local.get(null, (values) => {
      if (chrome.runtime.lastError) {
        status.textContent = chrome.runtime.lastError.message;
        return;
      }
      toggle.checked = values.storeBlockingEnabled === true;
      updateVisibility();
      list.replaceChildren();
      const stores = slmeStores
        .entries(values)
        .map(([, store]) => store)
        .sort((a, b) => (a.name || a.id).localeCompare(b.name || b.id));
      for (const store of stores) {
        const row = document.createElement("li"),
          label = document.createElement("span"),
          button = document.createElement("button");
        label.textContent = store.name
          ? store.name + " · #" + store.id
          : "Store #" + store.id;
        button.textContent = "Unblock";
        button.setAttribute("aria-label", "Unblock " + label.textContent);
        button.onclick = async () => {
          try {
            await slmeStores.send({ type: "unblock-store", id: store.id });
            status.textContent = label.textContent + " unblocked.";
          } catch (error) {
            status.textContent = error.message;
          }
        };
        row.append(label, button);
        list.append(row);
      }
      document.getElementById("noBlockedStores").hidden = stores.length > 0;
    });
  }
  toggle.addEventListener("change", () => {
    updateVisibility();
    chrome.storage.local.set({ storeBlockingEnabled: toggle.checked }, () => {
      if (chrome.runtime.lastError) {
        status.textContent = chrome.runtime.lastError.message;
        refresh();
      }
    });
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (manager.hidden) return;
    const text = input.value
      .trim()
      .replace(/^marketplace\.secondlife\.com\//i, slmeStores.origin + "/");
    const id = slmeStores.storeId(text);
    if (!id) {
      status.textContent =
        "Enter a Marketplace store URL containing /stores/ and its numeric ID.";
      input.focus();
      return;
    }
    try {
      const result = await slmeStores.send({ type: "block-store", id });
      status.textContent = result.added
        ? "Store #" + id + " added."
        : "Store #" + id + " is already on the list.";
      input.value = "";
    } catch (error) {
      status.textContent = error.message;
    }
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "sync" && changes.pluginEnabled) readMasterSwitch();
    if (
      area === "local" &&
      Object.keys(changes).some(
        (k) => k === "storeBlockingEnabled" || k.startsWith(slmeStores.prefix),
      )
    )
      refresh();
  });
  readMasterSwitch();
  refresh();
});
