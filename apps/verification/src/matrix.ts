import { spawnSync } from "node:child_process";
const args = process.argv.slice(3);
if (args.some((a) => /^--(events|dataset|baseline|out|scores|labels)(=|$)/.test(a)))
  throw Error("Use verify:performance for a single dataset, baseline or named output");
for (const size of [100, 1000, 10000, 100000, 1000000]) {
  const child = spawnSync(
    process.execPath,
    [
      "--max-old-space-size=6144",
      "--expose-gc",
      "apps/verification/src/cli.ts",
      "performance",
      "--events",
      String(size),
      ...args,
    ],
    { stdio: "inherit" },
  );
  if (child.status !== 0) {
    console.error("Stopped at", size, child.signal);
    process.exit(child.status ?? 1);
  }
}
