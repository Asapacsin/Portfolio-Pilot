import { build } from "esbuild";
import { mkdir, writeFile } from "node:fs/promises";

const shared = {
  bundle: true,
  format: "esm",
  target: "es2022",
  jsx: "automatic",
  loader: { ".css": "text" },
  logLevel: "warning",
};
await mkdir("dist", { recursive: true });
await build({
  ...shared,
  entryPoints: ["src/preview.tsx"],
  outfile: "dist/app.js",
  define: { "process.env.NODE_ENV": '"production"' },
});
await writeFile(
  "dist/index.html",
  '<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Portfolio Pilot</title><link rel="icon" href="data:,"></head><body><div id="root"></div><script type="module" src="/app.js"></script></body></html>',
);
