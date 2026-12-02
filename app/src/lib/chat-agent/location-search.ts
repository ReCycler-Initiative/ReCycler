import { normalizeMaterialText } from "@/lib/material-translations";
import type { ChatLocation } from "@/types";

export const SEARCH_LIMIT = 5;
export const NEAREST_LIMIT = 3;
// Same prefix matching as the training material search, so inflected words
// ("Kalevan", "Hervannassa") still match.
const TERM_PREFIX_LENGTH = 5;

// Looks up locations for the chat tools. Injected into createChatTools so
// the evals can use an in-memory implementation instead of the database.
export type LocationFinder = {
  search(queries: string[]): Promise<ChatLocation[]>;
  // null when the user's position is not known.
  nearest(choices: string[]): Promise<ChatLocation[] | null>;
};

// Lowercased, diacritic-free word prefixes of the queries.
export const searchTerms = (queries: string[]) => [
  ...new Set(
    queries
      .flatMap((query) => normalizeMaterialText(query).split(" "))
      .filter((term) => term.length >= 3)
      .map((term) => term.slice(0, TERM_PREFIX_LENGTH))
  ),
];

// The locations whose name and address contain the most terms. Only the best
// score is kept, so "Rinki-ekopiste Kaleva" does not also return every other
// "Rinki-ekopiste".
export const rankBySearchTerms = (locations: ChatLocation[], terms: string[]) => {
  const scored = locations.map((location) => {
    const text = normalizeMaterialText(`${location.name} ${location.address ?? ""}`);
    return { location, score: terms.filter((term) => text.includes(term)).length };
  });
  const best = Math.max(0, ...scored.map(({ score }) => score));
  return scored
    .filter(({ score }) => score > 0 && score === best)
    .slice(0, SEARCH_LIMIT)
    .map(({ location }) => location);
};
