/* global URL */
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { basename } from "node:path";

createServer(async (request, response) => {
  try {
    const name = basename(new URL(request.url, "http://localhost").pathname);
    const body = await readFile(new URL(`./fixtures/${name}`, import.meta.url));
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(body);
  } catch {
    response.writeHead(404).end();
  }
}).listen(4173, "127.0.0.1");
