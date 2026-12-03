document.addEventListener("DOMContentLoaded", () => {
  const toggle = document.getElementById("togglePlugin");
  const advanced = document.getElementById("advancedFiltersContainer");
  const status = document.getElementById("statusMessage");

  function showStatus(message) {
    status.textContent = message;
    status.style.display = "block";
    setTimeout(() => {
      status.style.display = "none";
    }, 3000);
  }

  function showEnabled(enabled) {
    toggle.textContent = enabled ? "Disable Plugin" : "Enable Plugin";
    toggle.className = enabled ? "enabled" : "disabled";
  }

  function togglePlugin() {
    chrome.storage.sync.get("pluginEnabled", (saved) => {
      if (chrome.runtime.lastError) return showStatus("Error toggling plugin");
      const enabled = !(
        saved.pluginEnabled === undefined || saved.pluginEnabled
      );
      chrome.storage.sync.set({ pluginEnabled: enabled }, () => {
        if (chrome.runtime.lastError)
          return showStatus("Error toggling plugin");
        showEnabled(enabled);
        showStatus(
          "Plugin " + (enabled ? "enabled" : "disabled") + " successfully!",
        );
      });
    });
  }

  const tabs = document.querySelectorAll(".tab");
  for (const tab of tabs) {
    tab.addEventListener("click", () => {
      for (const other of tabs) other.classList.remove("active");
      for (const panel of document.querySelectorAll(".tab-content"))
        panel.classList.remove("active");
      tab.classList.add("active");
      document.getElementById(tab.dataset.tab + "Tab").classList.add("active");
    });
  }
  document.getElementById("versionNumber").textContent =
    "v" + chrome.runtime.getManifest().version;
  chrome.storage.sync.get(Object.keys(slMarketplaceDefaults), (saved) => {
    if (chrome.runtime.lastError) {
      showStatus("Error loading settings");
      console.error(chrome.runtime.lastError);
      return;
    }
    const missing = {};
    for (const [key, value] of Object.entries(slMarketplaceDefaults)) {
      if (saved[key] === undefined) missing[key] = value;
    }
    if (Object.keys(missing).length) {
      chrome.storage.sync.set(missing, () => {
        if (chrome.runtime.lastError)
          console.error(
            "Error saving default settings:",
            chrome.runtime.lastError,
          );
      });
    }
    const settings = { ...saved, ...missing };
    for (const [key, value] of Object.entries(settings)) {
      if (key === "pluginEnabled") continue;
      const checkbox = document.getElementById(key);
      checkbox.checked = value;
      checkbox.addEventListener("change", () => {
        chrome.storage.sync.set({ [key]: checkbox.checked }, () => {
          showStatus(
            chrome.runtime.lastError
              ? "Error saving setting"
              : "Setting saved successfully!",
          );
        });
        if (key === "enableAdvancedFilters")
          advanced.style.display = checkbox.checked ? "block" : "none";
      });
    }
    showEnabled(settings.pluginEnabled);
    advanced.style.display = settings.enableAdvancedFilters ? "block" : "none";
    toggle.addEventListener("click", togglePlugin);
  });
});
