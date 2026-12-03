import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright-core";

const extension = resolve(process.argv[2] ?? "dist/chromium");
const { version } = JSON.parse(
  await readFile(new URL("../package.json", import.meta.url), "utf8"),
);
const context = await chromium.launchPersistentContext("", {
  channel: "chromium",
  args: [
    "--disable-extensions-except=" + extension,
    "--load-extension=" + extension,
  ],
});
try {
  const worker =
    context.serviceWorkers()[0] ??
    (await context.waitForEvent("serviceworker", { timeout: 15000 }));
  // This executes in the extension worker, where Chrome exposes its manifest.
  const manifest = await worker.evaluate(() =>
    globalThis.chrome.runtime.getManifest(),
  );
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.version, version);
  assert.equal(
    new URL(worker.url()).pathname,
    "/" + manifest.background.service_worker,
  );

  const popup = await context.newPage();
  await popup.goto(new URL(manifest.action.default_popup, worker.url()).href);
  await popup.getByText("v" + version, { exact: true }).waitFor();
  await popup.getByText("Stores", { exact: true }).click();
  await popup.locator("#storeBlockingEnabled").check();
  await popup
    .locator("#storeUrl")
    .fill("https://marketplace.secondlife.com/stores/123");
  await popup.getByRole("button", { name: "Add", exact: true }).click();
  await popup
    .locator("#blockedStores")
    .getByText("Store #123", { exact: true })
    .waitFor();

  const page = await context.newPage();
  const url = "https://marketplace.secondlife.com/products/search";
  await page.route(url, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<main><div class="listing-grid"><div class="listing-card"><div class="listing-card__body"></div><img class="listing-card__image" src="data:image/gif,?1700000000"><a href="/stores/123">Sample store</a></div></div></main>',
    }),
  );
  await page.goto(url);
  await page
    .locator(".listing-card[data-slme-store-hidden] .slme-gallery-date")
    .waitFor({ state: "attached" });
  console.log(
    "Verified Manifest V3, popup, background messaging and content scripts in Chromium " +
      context.browser().version(),
  );
} finally {
  await context.close();
}
