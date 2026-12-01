/**
 * Local preview server for the panel UI.
 *
 * The panel only talks to OpenChamber through postMessage, so it renders fine
 * in a plain browser: everything falls back to demo mode (see `hostReady` in
 * src/openchamber/host.ts). Use this to iterate on layout without opening the app.
 *
 *   npm run preview   →  http://localhost:4173/
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = normalize(join(fileURLToPath(new URL(".", import.meta.url)), ".."));
const PORT = Number(process.env.PORT ?? 4173);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
};

createServer(async (request, response) => {
  const url = decodeURIComponent((request.url ?? "/").split("?")[0]);

  // Redirect instead of rewriting, so relative `main.js` resolves inside /panel.
  if (url === "/" || url === "/index.html") {
    response.writeHead(302, { location: "/panel/index.html" }).end();
    return;
  }

  const relative = url;
  const target = normalize(join(ROOT, relative));

  if (!target.startsWith(ROOT)) {
    response.writeHead(403).end("Forbidden");
    return;
  }

  try {
    const body = await readFile(target);
    response.writeHead(200, { "content-type": MIME[extname(target)] ?? "application/octet-stream" });
    response.end(body);
  } catch {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end(`404 ${relative}`);
  }
}).listen(PORT, () => {
  console.log(`会议向导预览：http://localhost:${PORT}/`);
});
