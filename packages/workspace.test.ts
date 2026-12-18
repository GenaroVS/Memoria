import { test } from "vitest";
test("loads the library entry points without a browser", async () => {
  await import("./core/src/index");
  await import("./scoring/src/index");
  await import("./renderer/src/index");
});
