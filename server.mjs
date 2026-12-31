import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";

const directory = dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORTFOLIO_PORT ?? 4281);
const paths = new Map([
  ["/", [resolve(directory, "dist/index.html"), "text/html; charset=utf-8"]],
  [
    "/app.js",
    [resolve(directory, "dist/app.js"), "text/javascript; charset=utf-8"],
  ],
]);
const server = createServer(async (request, response) => {
  if (
    request.headers.host !== `127.0.0.1:${port}` &&
    request.headers.host !== `localhost:${port}`
  ) {
    response.writeHead(403).end();
    return;
  }
  const path = new URL(request.url ?? "/", `http://127.0.0.1:${port}`).pathname;
  const entry = paths.get(path);
  if (request.method !== "GET" || !entry) {
    response.writeHead(404).end();
    return;
  }
  try {
    const content = await readFile(entry[0]);
    response.writeHead(200, {
      "Content-Type": entry[1],
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy":
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
      "Referrer-Policy": "no-referrer",
    });
    response.end(content);
  } catch {
    response.writeHead(404).end();
  }
});
server.on("error", (error) => {
  console.error(
    error.code === "EADDRINUSE"
      ? `Port ${port} is in use. Choose another PORTFOLIO_PORT.`
      : "Could not start the dashboard server.",
  );
  process.exitCode = 1;
});
server.listen(port, "127.0.0.1", () =>
  console.log(`Portfolio dashboard running at http://127.0.0.1:${port}`),
);
