import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { BUNDLED_MULTILINGUAL } from "../models/config";
import { loadBundledFiles } from "./model-store";

describe("loadBundledFiles", () => {
  it("reads the files of the package and unpacks the tokenizer", async () => {
    const asked: string[] = [];
    const fetchFile = (async (url: URL) => {
      asked.push(url.href);
      if (url.pathname.endsWith(".gz")) return new Response(gzipSync('{"a":1}'));
      return new Response(url.pathname.endsWith(".json") ? "{}" : new Uint8Array([7]));
    }) as typeof fetch;

    const data = await loadBundledFiles(BUNDLED_MULTILINGUAL, "ext://id/", fetchFile);

    expect([...data.model]).toEqual([7]);
    expect(data.tokenizer).toEqual({ a: 1 });
    expect(asked.every((url) => url.startsWith("ext://id/model/precise/"))).toBe(true);
  });
});
