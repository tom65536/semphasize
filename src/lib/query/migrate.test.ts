import { describe, expect, it } from "vitest";
import { regexHints, termToQuery } from "./migrate";
import { parseQuery } from "./parser";

describe("migration of plain terms", () => {
  it("keeps words and escapes special characters", () => {
    expect(termToQuery("New York")).toBe("New York");
    expect(termToQuery("client-server")).toBe("client server");
    expect(termToQuery("C++ compiler")).toBe("/C\\+\\+/ compiler");
    expect(termToQuery("TCP/IP")).toBe("/TCP\\/IP/");
    expect(termToQuery("U.S.")).toBe("/U\\.S/");
    for (const term of ["C++", "f(x)", "a,b", "#1", "(w)", "<<x>>", "a/b"]) {
      expect(() => parseQuery(termToQuery(term))).not.toThrow();
    }
  });

  it("suggests a regular expression for symbols that would be ignored", () => {
    expect(regexHints("c++ (w) .NET C#")).toEqual(["/c\\+\\+/", "/\\.NET/", "/C#/"]);
    expect(regexHints("/c\\+\\+/ Haus# end.")).toEqual([]);
  });
});
