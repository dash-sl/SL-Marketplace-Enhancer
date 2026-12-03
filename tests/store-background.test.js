import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createContext, runInContext } from "node:vm";
import { randomUUID } from "node:crypto";

async function start() {
  const values = { storeBlockingEnabled: true };
  const requests = [];
  let handle;
  function storage(data) {
    return {
      get(key, cb) {
        queueMicrotask(() => cb({ [key]: structuredClone(data[key]) }));
      },
      set(changes, cb) {
        Object.assign(data, structuredClone(changes));
        queueMicrotask(cb);
      },
      remove(key, cb) {
        delete data[key];
        queueMicrotask(cb);
      },
    };
  }
  const event = { addListener() {} };
  const ctx = createContext({
    URL,
    console,
    crypto: { randomUUID },
    chrome: {
      runtime: {
        onInstalled: event,
        onStartup: event,
        onMessage: {
          addListener(cb) {
            handle = cb;
          },
        },
      },
      contextMenus: { onClicked: event },
      storage: { local: storage(values), sync: storage({}), onChanged: event },
      tabs: {
        sendMessage(tab, msg, frame, cb) {
          requests.push({ tab, msg, cb });
        },
      },
    },
  });
  for (const file of ["stores", "background"])
    runInContext(
      await readFile(
        new URL("../src/" + file + ".js", import.meta.url),
        "utf8",
      ),
      ctx,
    );
  function message(msg, tab = 1) {
    return new Promise((resolve, reject) =>
      handle(
        msg,
        { url: "https://marketplace.secondlife.com/", tab: { id: tab } },
        (result) => {
          if (result.ok) resolve(result.value);
          else reject(new Error(result.error));
        },
      ),
    );
  }
  return { values, requests, message };
}
const settle = () => new Promise((resolve) => setImmediate(resolve));

test("seller lookups coalesce across tabs, bound concurrency, expire and fail open", async () => {
  const { values, requests, message } = await start();
  const url = "https://marketplace.secondlife.com/s/boots/";
  const lookup = (i, tab = 1) =>
    message({ type: "lookup-store", url: url + i, visible: true }, tab);
  const a = lookup(1),
    same = lookup(1, 2),
    b = lookup(2),
    c = lookup(3);
  await settle();
  assert.equal(requests.length, 2);
  const store = { id: "42", name: "Test Shop" };
  requests[0].cb(store);
  await a;
  await same;
  await settle();
  assert.equal(requests.length, 3);
  requests[1].cb(null);
  requests[2].cb(store);
  assert.equal(await b, null);
  await c;
  assert.equal((await lookup(1)).id, "42");
  assert.equal(requests.length, 3);
  values.sellerLookupCache[url + "1"].expires = 0;
  const again = lookup(1);
  await settle();
  assert.equal(requests.length, 4);
  requests[3].cb(null);
  assert.equal(await again, null);
  values.storeBlockingEnabled = false;
  assert.equal(await lookup(4), null);
  assert.equal(requests.length, 4);
});
test("duplicate stores share one revision and stale Undo preserves a later re-block", async () => {
  const { values, message } = await start();
  const add = () =>
    message({ type: "block-store", id: "42", name: "Test Shop" });
  const [first, second] = await Promise.all([add(), add()]);
  assert.equal(first.added, true);
  assert.equal(second.added, false);
  await message({ type: "unblock-store", id: "42" });
  const replacement = await add();
  await message({
    type: "unblock-store",
    id: "42",
    revision: first.store.revision,
  });
  assert.equal(values["blockedStore:42"].revision, replacement.store.revision);
});
