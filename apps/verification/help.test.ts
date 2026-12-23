import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const entry = fileURLToPath(new URL("./src/verify.ts", import.meta.url));

test.each([
  ["all", "verify:matrix"],
  ["correctness", "--runs"],
  ["e2e", "--distribution"],
  ["performance", "--baseline"],
  ["ranking", "--weights"],
  ["matrix", "--samples"],
])("%s help exits before validation or verification", (mode, option) => {
  for (const flag of ["-h", "--help"]) {
    const output = execFileSync(process.execPath, [entry, mode, "--invalid", flag], {
      encoding: "utf8",
    });
    expect(output).toContain("Usage: pnpm verify");
    expect(output).toContain(option);
    expect(output).toContain("Example:");
    if (mode === "matrix") expect(output).not.toMatch(/--events|--dataset|--baseline|--out/);
  }
});
