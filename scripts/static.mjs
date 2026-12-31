// Test the same files at the domain root and a repository subpath.
import { createServer } from "node:http";
import { createReadStream, statSync } from "node:fs";
import { resolve, extname, sep } from "node:path";
const root = resolve(process.argv[2] || "dist");
const types = {
  ".js": "text/javascript",
  ".wasm": "application/wasm",
  ".html": "text/html",
  ".json": "application/json",
  ".css": "text/css",
  ".wav": "audio/wav",
  ".woff2": "font/woff2",
};
createServer((req, res) => {
  const path = new URL(req.url, "http://localhost").pathname.replace(
    /^\/Tempo-Chess\//,
    "/",
  );
  const file = resolve(
    root,
    "." + path + (path.endsWith("/") ? "index.html" : ""),
  );
  if (
    !file.startsWith(root + sep) ||
    !statSync(file, { throwIfNoEntry: false })?.isFile()
  ) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { "Content-Type": types[extname(file)] || "text/plain" });
  createReadStream(file).pipe(res);
}).listen(Number(process.argv[3] || 8766), "127.0.0.1");
