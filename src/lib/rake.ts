/** Rapid Automatic Keyword Extraction (Rose et al., 2010). */
export type StopLanguage = "en" | "de";

const words = (list: string): Set<string> => new Set(list.split(" "));

export const STOP_WORDS: Record<StopLanguage, Set<string>> = {
  en: words(
    "a about above after again against all also am an and any are as at be because been before " +
      "being below between both but by can cannot could did do does doing down during each few for " +
      "from further had has have having he her here hers herself him himself his how i if in into is " +
      "it its itself just may me might more most must my myself no nor not now of off on once only " +
      "or other our ours ourselves out over own same shall she should so some such than that the " +
      "their theirs them themselves then there these they this those through to too under until up " +
      "upon us very was we were what when where which while who whom why will with would you your " +
      "yours yourself yourselves one two many much however thus therefore use used using new like",
  ),
  de: words(
    "aber alle allem allen aller alles als also am an ander andere anderem anderen anderer anderes " +
      "auch auf aus bei beim bereits bin bis bist da damit dann das dass daß dein deine dem den der " +
      "des dessen die dies diese diesem diesen dieser dieses doch dort du durch ein eine einem einen " +
      "einer eines einige er es etwas euch euer für gegen gewesen hab habe haben hat hatte hatten " +
      "hier hin hinter ich ihm ihn ihnen ihr ihre ihrem ihren ihrer ihres im in indem ins ist ja " +
      "jede jedem jeden jeder jedes jene jetzt kann kein keine keinem keinen keiner können könnte " +
      "machen man manche mehr mein meine mit muss musste nach nicht nichts noch nun nur ob oder ohne " +
      "schon sehr sein seine seinem seinen seiner seit selbst sich sie sind so solche soll sollte " +
      "sondern sonst um und uns unser unter viel vom von vor während war waren warst was weg weil " +
      "weiter welche welchem welchen welcher welches wenn werde werden wie wieder will wir wird " +
      "wirst wo wollen wurde wurden zu zum zur zwar zwischen über",
  ),
};

export interface Keyword {
  text: string;
  score: number;
}

const MAX_WORDS = 3;

/** Candidate phrases: words between stop words and punctuation. */
export function candidates(text: string, language: StopLanguage): string[][] {
  const stop = STOP_WORDS[language];
  const result: string[][] = [];
  let phrase: string[] = [];
  const end = (): void => {
    if (phrase.length > 0 && phrase.length <= MAX_WORDS) result.push(phrase);
    phrase = [];
  };
  for (const [token] of text.toLowerCase().matchAll(/[\p{L}\p{N}][\p{L}\p{M}\p{N}-]*|[^\s]/gu)) {
    const isWord = /^[\p{L}\p{N}]/u.test(token) && /\p{L}/u.test(token);
    if (!isWord || token.length < 2 || stop.has(token)) end();
    else phrase.push(token);
  }
  end();
  return result;
}

/** The best phrases; a word scores by degree divided by frequency. */
export function extractKeywords(
  paragraphs: readonly string[],
  language: StopLanguage,
  limit = 15,
): Keyword[] {
  const phrases = paragraphs.flatMap((paragraph) => candidates(paragraph, language));
  const frequency = new Map<string, number>();
  const degree = new Map<string, number>();
  for (const phrase of phrases) {
    for (const word of phrase) {
      frequency.set(word, (frequency.get(word) ?? 0) + 1);
      degree.set(word, (degree.get(word) ?? 0) + phrase.length);
    }
  }
  const scores = new Map<string, number>();
  const count = new Map<string, number>();
  for (const phrase of phrases) {
    const key = phrase.join(" ");
    count.set(key, (count.get(key) ?? 0) + 1);
    scores.set(
      key,
      phrase.reduce((sum, word) => sum + degree.get(word)! / frequency.get(word)!, 0),
    );
  }
  // Phrases that occur only once say little about a longer text.
  const repeated = [...scores].filter(([key]) => count.get(key)! > 1);
  return (repeated.length > 0 ? repeated : [...scores])
    .map(([text, score]) => ({ text, score }))
    .sort((a, b) => b.score - a.score || count.get(b.text)! - count.get(a.text)!)
    .slice(0, limit);
}

/** Positions of the keywords in a paragraph, whole words only. */
export function findKeywords(
  text: string,
  keywords: readonly Keyword[],
): { start: number; end: number; term: string }[] {
  return keywords.flatMap(({ text: term }) => {
    // Keywords consist of letters, digits and hyphens: nothing to escape.
    const pattern = new RegExp(
      `(?<![\\p{L}\\p{M}\\p{N}-])${term.replaceAll(" ", "\\s+")}(?![\\p{L}\\p{M}\\p{N}-])`,
      "giu",
    );
    return Array.from(text.matchAll(pattern), (match) => ({
      start: match.index,
      end: match.index + match[0].length,
      term,
    }));
  });
}
