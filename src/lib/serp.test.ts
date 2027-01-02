import { describe, expect, it } from "vitest";
import { parseQuery } from "./query/parser";
import { extractQuery, queryToTerms } from "./serp";

describe("extractQuery", () => {
  it.each([
    "https://www.google.com/search?q=solar+panels&hl=en",
    "https://google.de/search?q=solar%20panels",
    "https://www.bing.com/search?q=solar+panels",
    "https://duckduckgo.com/?q=solar+panels&ia=web",
    "https://html.duckduckgo.com/html/?q=solar+panels",
    "https://search.brave.com/search?q=solar+panels&source=web",
    "https://www.ecosia.org/search?q=solar%20panels",
    "https://scholar.google.de/scholar?hl=de&q=solar+panels",
    "https://ieeexplore.ieee.org/search/searchresult.jsp?newsearch=true&queryText=solar%20panels",
    "https://pubs.acs.org/search-results?page=1&q=solar%20panels",
    "https://dl.acm.org/action/doSearch?AllField=solar+panels",
    "https://www.semanticscholar.org/search?q=solar%20panels&sort=relevance",
    "https://pubmed.ncbi.nlm.nih.gov/?term=solar+panels",
    "https://core.ac.uk/search?q=solar%20panels",
    "https://core.ac.uk/search/?q=solar%20panels",
    "https://www.base-search.net/Search/Results?lookfor=solar+panels&type=all",
  ])("reads the query of %s", (url) => {
    expect(extractQuery(url)).toBe("solar panels");
  });

  it.each([
    "https://example.com/search?q=solar",
    "https://www.google.com.evil.test/search?q=solar",
    "https://www.google.com/maps?q=solar",
    "https://www.google.com/search?tbm=isch",
  ])("ignores %s", (url) => {
    expect(extractQuery(url)).toBeUndefined();
  });
});

describe("queryToTerms", () => {
  it("keeps phrases and drops stop words, exclusions and operators", () => {
    expect(queryToTerms('the "heat pump" costs -oil site:example.com OR Solar costs')).toEqual([
      "heat pump",
      "costs",
      "solar",
    ]);
  });

  it.each([
    '("All Metadata":solar) AND ("Document Title":"heat pump") NOT ("Abstract":oil)',
    'solar[Title] AND "heat pump"[tiab] NOT oil[mh]',
    'title:solar AND abstract:"heat pump" -title:oil',
  ])("leaves out the field names of %s", (query) => {
    expect(queryToTerms(query)).toEqual(["solar", "heat pump"]);
  });

  it("only produces valid queries", () => {
    const terms = queryToTerms("c++ (a) [b] /x/ #hash? wind-power , 4w");
    for (const term of terms) expect(() => parseQuery(term)).not.toThrow();
  });
});
