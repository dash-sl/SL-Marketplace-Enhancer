import { mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { unzipSync, zipSync } from "fflate";

const root = fileURLToPath(new URL("../", import.meta.url));
const src = join(root, "src");
const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const template = JSON.parse(
  await readFile(join(src, "manifest.firefox.json"), "utf8"),
);

// Only named runtime files and the license can enter a browser package.
const files = [
  "content.js",
  "stores.js",
  "store-filter.js",
  "store-filter.css",
  "store-options.js",
  "background.js",
  "settings.js",
  "options.js",
  "popup.html",
  "popup.css",
  "icons/icon_16.png",
  "icons/icon_48.png",
  "icons/icon_128.png",
];
for (const target of ["firefox", "chromium"]) {
  const manifest = { ...structuredClone(template), version: pkg.version };
  if (target === "chromium") {
    manifest.manifest_version = 3;
    manifest.background = { service_worker: "background.js" };
    const { default_popup, default_icon } = manifest.browser_action;
    manifest.action = { default_popup, default_icon };
    delete manifest.browser_action;
    delete manifest.browser_specific_settings;
  }
  const entries = {
    "manifest.json": Buffer.from(JSON.stringify(manifest, null, 2) + "\n"),
    LICENSE: await readFile(join(root, "LICENSE")),
  };
  for (const name of files) entries[name] = await readFile(join(src, name));
  const destination = join(root, "dist", target);
  await rm(destination, { recursive: true, force: true });
  await mkdir(join(destination, "icons"), { recursive: true });
  for (const [name, bytes] of Object.entries(entries)) {
    await writeFile(join(destination, name), bytes);
  }
  if (process.argv.includes("--zip")) {
    const folder = join(root, "artifacts");
    await mkdir(folder, { recursive: true });
    const archive = zipSync(entries, { level: 9, mtime: new Date(2000, 0, 1) });
    const unpacked = unzipSync(archive);
    for (const [name, bytes] of Object.entries(entries)) {
      if (!bytes.equals(unpacked[name]))
        throw new Error("ZIP verification failed for " + name);
    }
    const filename = pkg.name + "-" + pkg.version + "-" + target + ".zip";
    await writeFile(join(folder, filename), archive);
    console.log("Packaged artifacts/" + filename);
  }
}
