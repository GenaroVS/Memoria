import { expect, it } from "vitest";
import type { DisclosureProvider } from "@memoria/core";
import { requestMembers } from "./model";

it("ignores a superseded member page even if the provider completes after cancellation", async () => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => (release = resolve));
  const provider: Pick<DisclosureProvider, "getMembers"> = {
    async getMembers({ key }) {
      if (key === "old") await pending;
      return { ok: true, value: { items: [], nextCursor: key } };
    },
  };
  const received: string[] = [];
  const load = (key: string) =>
    requestMembers(provider, { level: 1, key, limit: 1 }, (page) =>
      received.push(page.nextCursor!),
    );
  const cancel = load("old");
  cancel();
  load("new");
  await Promise.resolve();
  expect(received).toEqual(["new"]);
  release();
  await pending;
  await Promise.resolve();
  expect(received).toEqual(["new"]);
});
