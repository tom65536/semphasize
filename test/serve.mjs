/* global URL */
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { basename } from "node:path";

createServer(async (request, response) => {
  try {
    const { pathname } = new URL(request.url, "http://localhost");
    // Only basenames, from the fixtures or from the test models.
    const model = pathname.startsWith("/model/");
    const inStatic = pathname.startsWith("/model/static/");
    const folder = inStatic ? "fixtures/model/static" : model ? "fixtures/model" : "fixtures";
    const body = await readFile(new URL(`./${folder}/${basename(pathname)}`, import.meta.url));
    const type = model ? "application/octet-stream" : "text/html; charset=utf-8";
    response.writeHead(200, { "content-type": type, "access-control-allow-origin": "*" }).end(body);
  } catch {
    response.writeHead(404).end();
  }
}).listen(4173, "127.0.0.1");
