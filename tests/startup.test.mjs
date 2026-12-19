import { test } from "node:test";
import a from "node:assert/strict";
import { registerHooks } from "node:module";
test("冷启动·系统接口缺失时报告各安装失败", async (t) => {
  const once = {};
  globalThis.Hooks = { once: (k, f) => (once[k] = f), on() {} };
  globalThis.game = { system: { id: "D35E" }, socket: { on() {} } };
  registerHooks({
    resolve(s, c, n) {
      if (s.includes("/systems/D35E/")) throw Error("missing D35E");
      return n(s, c);
    },
  });
  const log = t.mock.method(console, "error", () => {});
  await import("../scripts/automation/main.js");
  once.ready();
  await new Promise((r) => setImmediate(r));
  a.equal(log.mock.callCount(), 10);
});
