import { build } from "esbuild";
import { mkdir, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
await mkdir(".sites-runtime/tests", { recursive: true });
await build({
  entryPoints: ["tests/model.test.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile: ".sites-runtime/tests/model.test.mjs",
});
const result = spawnSync(
  process.execPath,
  ["--test", ".sites-runtime/tests/model.test.mjs"],
  { stdio: "inherit" },
);
process.exitCode = result.status ?? 1;
