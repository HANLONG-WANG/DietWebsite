import { build } from "esbuild";
import { mkdir, readdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
const outdir = ".sites-runtime/tests";
await mkdir(outdir, { recursive: true });
const files = (await readdir("tests")).filter((name) =>
  name.endsWith(".test.ts"),
);
await build({
  entryPoints: files.map((name) => "tests/" + name),
  bundle: true,
  loader: { ".md": "text" },
  platform: "node",
  format: "esm",
  outdir,
  outExtension: { ".js": ".mjs" },
});
const result = spawnSync(
  process.execPath,
  [
    "--test",
    "--experimental-test-isolation=none",
    ...files.map((name) => outdir + "/" + name.replace(/\.ts$/, ".mjs")),
  ],
  { stdio: "inherit" },
);
process.exitCode = result.status ?? 1;
