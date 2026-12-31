import { describe, expect, it } from "vitest";
import { compileQuery, countDistinct } from "./evaluate";
import { parseQuery, QueryError } from "./parser";
import type { Options } from "./pattern";
import { combine, tokenizeParagraph } from "./tokenizer";

/** The highlighted words of all paragraphs, in document order. */
function find(query: string, text: string | string[], options: Partial<Options> = {}): string {
  const paragraphs = [text].flat();
  const tokens = combine(paragraphs.map(tokenizeParagraph));
  const evaluate = compileQuery(parseQuery(query), {
    caseSensitive: false,
    stemming: false,
    language: "en",
    ...options,
  });
  const leaves = new Set(evaluate(tokens).flatMap((hit) => hit.leaves));
  return [...leaves]
    .sort((a, b) => a - b)
    .map((i) => paragraphs[tokens[i]!.paragraph]!.slice(tokens[i]!.start, tokens[i]!.end))
    .join("|");
}

describe("terms", () => {
  it("applies wildcards to whole words", () => {
    const text = "car cars carts care scar";
    expect(find("car", text)).toBe("car");
    expect(find("car#", text)).toBe("car|cars|care");
    expect(find("car?", text)).toBe("car|cars|carts|care");
    expect(find("car!", text)).toBe("cars|care");
    expect(find("?car", text)).toBe("car|scar");
  });

  it("expands umlauts and sharp s in one direction only", () => {
    const names = "Müller Mueller Muller";
    expect(find("Müller", names)).toBe("Müller|Mueller|Muller");
    expect(find("Mueller", names)).toBe("Mueller");
    expect(find("Maß", "Maß Mass Mas Masse")).toBe("Maß|Mass|Mas");
    expect(find("öl", "Öl Oel Ol")).toBe("Öl|Oel|Ol");
  });

  it("matches regular expressions against one whole token", () => {
    const text = "Use C++, C# or .NET (really C).";
    expect(find("c", text)).toBe("C|C|C");
    expect(find("/c\\+\\+/", text)).toBe("C++");
    expect(find("<<c#>>", text)).toBe("C#");
    expect(find("/\\.net/", text)).toBe(".NET");
    expect(find("/re.*/", text)).toBe("really");
    expect(find("/c.*or/", text)).toBe("");
  });

  it("respects case and stemming", () => {
    expect(find("US", "US us", { caseSensitive: true })).toBe("US");
    expect(find("running", "run runs running runner", { stemming: true })).toBe("run|runs|running");
    expect(find("run?", "run runner", { stemming: true })).toBe("run|runner");
    expect(find("Haus", "Häuser Hausbau", { stemming: true, language: "de" })).toBe("Häuser");
    expect(find("Apple", "Apples apples", { stemming: true, caseSensitive: true })).toBe("Apples");
  });

  it("keeps @ inside words and ignores soft hyphens", () => {
    expect(find("a@b", "mail a@b now")).toBe("a@b");
    expect(find("wort", "Wo\u00adrt")).toBe("Wo\u00adrt");
  });
});

describe("overlaid tokens", () => {
  it("trims brackets, quotes and sentence punctuation", () => {
    const overlays = (text: string) =>
      tokenizeParagraph(text)
        .tokens.filter((token) => token.overlay)
        .map((token) => token.text);
    expect(overlays('"C++" (C#), .NET. client-server f(x). (plain) end.')).toEqual([
      "C++",
      "C#",
      ".NET",
      "client-server",
      "f(x)",
    ]);
  });

  it("does not count as additional words", () => {
    expect(find("c (w) code", "c++ code")).toBe("c|code");
    expect(find("/c\\+\\+/ (w) code", "c++ code")).toBe("c++|code");
    expect(find("/client-server/ (w) model", "a client-server model")).toBe("client-server|model");
  });
});

describe("word operators", () => {
  const text = "big red data and data that is big";

  it("supports alternatives and adjacency", () => {
    expect(find("red , that", text)).toBe("red|that");
    expect(find("big red", text)).toBe("big|red");
    expect(find("big (W) data", text)).toBe("");
    expect(find("big (1W) data", text)).toBe("big|data");
    expect(find("data (w) red", text)).toBe("");
    expect(find("data (a) red", text)).toBe("red|data");
    expect(find("big (2a) data", text)).toBe("big|data|data|big");
  });

  it("writes operators in any case", () => {
    expect(find("big (1w) data", text)).toBe(find("big (1W) data", text));
    expect(find("data (NoTw) that", text)).toBe("data");
  });

  it("joins words with (D) and hyphen, also over alternatives", () => {
    const variants = "database data base data-base data big base";
    expect(find("data-base", variants)).toBe("database|data|base|data|base");
    expect(find("data (d) base", variants)).toBe(find("data-base", variants));
    expect(find("(D)[data base]", variants)).toBe(find("data-base", variants));
    expect(find("(a,b)-c", "ac bc b c x")).toBe("ac|bc|b|c");
    expect(find("a-b-c", "abc ab c a b c")).toBe("abc|ab|c|a|b|c");
  });

  it("binds (D) more strongly than proximity, and proximity more than the comma", () => {
    expect(find("x (w) a-b", "x ab")).toBe("x|ab");
    expect(find("a b , c", "a b c")).toBe("a|b|c");
    expect(find("a (w) (b , c)", "a c b")).toBe("a|c");
  });

  it("negates the directly following word", () => {
    expect(find("data (notw) that", "data that data")).toBe("data");
  });

  it("requires list items in one common window", () => {
    expect(find("(3A)[a b c]", "c x a x x b")).toBe("c|a|b");
    expect(find("(2A)[a b c]", "c x a x x b")).toBe("");
    // Each neighbour is close enough, the whole find is not.
    expect(find("(2A)[a b c]", "a x x b x x c")).toBe("");
    // The gap between two items is filled by the third one.
    expect(find("(0A)[a c b]", "a b c")).toBe("a|b|c");
    expect(find("(1W)[a b c]", "a b x c")).toBe("a|b|c");
    expect(find("(1W)[a b c]", "a c b")).toBe("");
    expect(find("(W)[a,x b]", "x b")).toBe("x|b");
    // Every occurrence that fits is highlighted, not only the first one.
    expect(find("(2A)[a b]", "a b b x b x x x b")).toBe("a|b|b");
    expect(find("(2W)[a b]", "a a b b")).toBe("a|a|b|b");
  });
});

describe("sentences and paragraphs", () => {
  const text = ["Cats sleep. Dogs bark.", "Birds sing."];

  it("handles (S) and (P)", () => {
    expect(find("cats (s) bark", text)).toBe("");
    expect(find("cats (1s) bark", text)).toBe("Cats|bark");
    expect(find("bark (s) dogs", text)).toBe("Dogs|bark");
    expect(find("cats (p) bark", text)).toBe("Cats|bark");
    expect(find("cats (p) sing", text)).toBe("");
    expect(find("cats (1P) sing", text)).toBe("Cats|sing");
    expect(find("(1S)[cats dogs]", text)).toBe("Cats|Dogs");
    expect(find("(P)[cats sing]", text)).toBe("");
  });

  it("handles NOTS and NOTP", () => {
    expect(find("cats (nots) bark", text)).toBe("Cats");
    expect(find("cats (nots) sleep", text)).toBe("");
    expect(find("cats (notp) bark", text)).toBe("");
    expect(find("cats (notp) sing", text)).toBe("Cats");
  });

  it("does not end a sentence at a line break of the source", () => {
    expect(find("a (s) b", "a\nb")).toBe("a|b");
  });
});

describe("errors and limits", () => {
  it("reports the position of syntax errors", () => {
    const error = (query: string) => {
      try {
        parseQuery(query);
      } catch (thrown) {
        if (thrown instanceof QueryError) return `${thrown.code} ${thrown.position}`;
      }
      return "ok";
    };
    expect(error("  ")).toBe("empty 0");
    expect(error("(a , b")).toBe("unbalanced 0");
    expect(error("a )")).toBe("unbalanced 2");
    expect(error("a (w)")).toBe("missingOperand 5");
    expect(error("a ,")).toBe("missingOperand 3");
    expect(error("/a")).toBe("unterminatedRegex 0");
    expect(error("/(/")).toBe("invalidRegex 0");
    expect(error(`/${"a".repeat(201)}/`)).toBe("tooLong 0");
    expect(error("a (2d) b")).toBe("invalidNumber 2");
    expect(error("(w) a")).toBe("listExpected 0");
    expect(error("(a b)-c")).toBe("joinOperand 5");
    expect(error("and/or c++ e.g. - x")).toBe("ok");
  });

  it("stays fast with frequent words and large distances", () => {
    const text = "the cat and the dog saw the big red house today. ".repeat(10);
    const tokens = combine(Array.from({ length: 100 }, () => tokenizeParagraph(text)));
    const options: Options = { caseSensitive: false, stemming: false, language: "en" };
    for (const query of [
      "(1000a)[the and cat dog red]",
      "(1000p)[the and cat dog]",
      "the (100p) and",
    ]) {
      const start = performance.now();
      const leaves = new Set(
        compileQuery(parseQuery(query), options)(tokens).flatMap((hit) => hit.leaves),
      );
      expect(performance.now() - start).toBeLessThan(2000);
      // Nothing is lost towards the end of the document.
      expect(Math.max(...leaves)).toBeGreaterThan(tokens.length - 15);
    }
    expect(find("?a?a?a?a?a?a?b", "a".repeat(200))).toBe("");
  });

  it("counts hits without overlaps", () => {
    const tokens = combine([tokenizeParagraph("new york, new york")]);
    const options: Options = { caseSensitive: false, stemming: false, language: "en" };
    expect(countDistinct(compileQuery(parseQuery("new york"), options)(tokens))).toBe(2);
  });
});
