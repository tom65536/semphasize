import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { BUNDLED_MULTILINGUAL } from "../models/config";
import { loadBundledFiles } from "./model-store";

describe("loadBundledFiles", () => {
  it("joins the parts of the model and unpacks the tokenizer", async () => {
    const asked: string[] = [];
    const fetchFile = (async (url: URL) => {
      asked.push(url.href);
      if (url.pathname.endsWith(".gz")) return new Response(gzipSync('{"a":1}'));
      if (url.pathname.endsWith(".json")) return new Response("{}");
      return new Response(new Uint8Array([Number(url.pathname.slice(-1))]));
    }) as typeof fetch;

    const data = await loadBundledFiles(BUNDLED_MULTILINGUAL, "ext://id/", fetchFile);

    // Two parts, put together in their order.
    expect([...data.model]).toEqual([0, 1]);
    expect(data.tokenizer).toEqual({ a: 1 });
    expect(asked.every((url) => url.startsWith("ext://id/model/precise/"))).toBe(true);
  });
});
