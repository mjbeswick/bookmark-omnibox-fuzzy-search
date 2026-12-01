export type BookmarkEntry = {
  id: string;
  title: string;
  folderPath: string;
  url: string;
  normalizedTitle: string;
  normalizedFolderPath: string;
  normalizedUrl: string;
  normalizedCombined: string;
};

export type RankedBookmarkEntry = BookmarkEntry & {
  score: number;
};

export const DEFAULT_MAX_SUGGESTIONS = 6;
export const DEFAULT_OMNIBOX_DESCRIPTION =
  "Search <match>bookmarks</match> by title, folder, or URL";
export const EMPTY_QUERY_DESCRIPTION =
  "Type a bookmark title, folder, or URL to search";

export function createBookmarkEntry(input: {
  id: string;
  title: string;
  folderPath: string;
  url: string;
}): BookmarkEntry {
  const title = input.title.trim() || "(untitled)";
  const folderPath = input.folderPath.trim();
  const normalizedTitle = normalizeText(title);
  const normalizedFolderPath = normalizeText(folderPath);
  const normalizedUrl = normalizeText(input.url);

  return {
    id: input.id,
    title,
    folderPath,
    url: input.url,
    normalizedTitle,
    normalizedFolderPath,
    normalizedUrl,
    normalizedCombined: [normalizedTitle, normalizedFolderPath, normalizedUrl]
      .filter(Boolean)
      .join(" "),
  };
}

export function searchBookmarks(
  bookmarkIndex: BookmarkEntry[],
  query: string,
  limit = DEFAULT_MAX_SUGGESTIONS,
): RankedBookmarkEntry[] {
  const normalizedQuery = normalizeText(query);
  if (!normalizedQuery) {
    return [];
  }

  const queryTerms = normalizedQuery.split(/\s+/).filter(Boolean);

  return bookmarkIndex
    .map((entry) => {
      const score = scoreBookmarkEntry(entry, normalizedQuery, queryTerms);
      return score > 0 ? { ...entry, score } : null;
    })
    .filter((entry): entry is RankedBookmarkEntry => entry !== null)
    .sort((left, right) => {
      if (right.score !== left.score) {
        return right.score - left.score;
      }

      if (left.title !== right.title) {
        return left.title.localeCompare(right.title);
      }

      return left.url.localeCompare(right.url);
    })
    .slice(0, limit);
}

export function buildSuggestionContent(
  entry: BookmarkEntry,
  prefix = "bookmark:",
): string {
  return `${prefix}${entry.id}`;
}

export function formatSuggestionDescription(entry: RankedBookmarkEntry): string {
  const pathPart = entry.folderPath
    ? `<dim>${escapeXml(entry.folderPath)}</dim>`
    : "<dim>Bookmarks</dim>";

  return [
    `<match>${escapeXml(entry.title)}</match>`,
    pathPart,
    `<url>${escapeXml(trimMiddle(entry.url, 80))}</url>`,
  ].join(" - ");
}

export function formatDefaultSuggestionDescription(
  entry: RankedBookmarkEntry,
): string {
  return [
    `Open top match <match>${escapeXml(entry.title)}</match>`,
    entry.folderPath ? `<dim>${escapeXml(entry.folderPath)}</dim>` : "",
  ]
    .filter(Boolean)
    .join(" - ");
}

export function formatNoMatchDescription(query: string): string {
  return `No bookmark matches for <match>${escapeXml(query)}</match>`;
}

export function normalizeText(value: string): string {
  return value
    .toLocaleLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function scoreBookmarkEntry(
  entry: BookmarkEntry,
  normalizedQuery: string,
  queryTerms: string[],
): number {
  const fields = [
    { text: entry.normalizedTitle, weight: 4, coverageBonus: 30 },
    { text: entry.normalizedFolderPath, weight: 3, coverageBonus: 24 },
    { text: entry.normalizedUrl, weight: 2, coverageBonus: 18 },
    { text: entry.normalizedCombined, weight: 1, coverageBonus: 12 },
  ];

  let matchedTerms = 0;
  let score = 0;

  for (const term of queryTerms) {
    let bestTermScore = -1;

    for (const field of fields) {
      const fieldScore = scoreTerm(field.text, term);
      if (fieldScore < 0) {
        continue;
      }

      bestTermScore = Math.max(bestTermScore, fieldScore * field.weight);
    }

    if (bestTermScore < 0) {
      continue;
    }

    matchedTerms += 1;
    score += bestTermScore;
  }

  if (matchedTerms < minimumTermMatches(queryTerms.length)) {
    return -1;
  }

  score += matchedTerms * 50;
  score -= (queryTerms.length - matchedTerms) * 10;

  if (entry.normalizedTitle.includes(normalizedQuery)) {
    score += 90;
  }

  if (entry.normalizedFolderPath.includes(normalizedQuery)) {
    score += 60;
  }

  if (entry.normalizedUrl.includes(normalizedQuery)) {
    score += 45;
  }

  if (entry.normalizedCombined.includes(normalizedQuery)) {
    score += 75;
  }

  for (const field of fields) {
    score += matchedTermCount(field.text, queryTerms) * field.coverageBonus;
  }

  score += Math.max(0, 20 - entry.folderPath.length / 10);
  score += Math.max(0, 15 - entry.url.length / 25);

  return score;
}

function matchedTermCount(text: string, queryTerms: string[]): number {
  if (!text || queryTerms.length === 0) {
    return 0;
  }

  let matchedTerms = 0;
  for (const term of queryTerms) {
    if (scoreTerm(text, term) >= 0) {
      matchedTerms += 1;
    }
  }

  return matchedTerms;
}

function minimumTermMatches(termCount: number): number {
  if (termCount <= 1) {
    return 1;
  }

  if (termCount === 2) {
    return 2;
  }

  return Math.max(2, Math.ceil(termCount * 0.6));
}

function scoreTerm(text: string, term: string): number {
  if (!text || !term) {
    return -1;
  }

  if (text === term) {
    return 180;
  }

  if (text.startsWith(term)) {
    return 145;
  }

  const wordBoundaryIndex = text.indexOf(` ${term}`);
  if (wordBoundaryIndex >= 0) {
    return 130 - wordBoundaryIndex / 10;
  }

  const substringIndex = text.indexOf(term);
  if (substringIndex >= 0) {
    return 115 - substringIndex / 10;
  }

  let queryIndex = 0;
  let score = 0;
  let firstMatchIndex = -1;
  let streak = 0;

  for (let index = 0; index < text.length && queryIndex < term.length; index += 1) {
    if (text[index] !== term[queryIndex]) {
      streak = 0;
      continue;
    }

    if (firstMatchIndex === -1) {
      firstMatchIndex = index;
    }

    streak += 1;
    score += 4 + Math.min(streak, 5);

    if (index === 0 || text[index - 1] === " ") {
      score += 6;
    }

    queryIndex += 1;
  }

  if (queryIndex !== term.length) {
    return -1;
  }

  score += Math.max(0, 35 - firstMatchIndex);
  score -= Math.max(0, text.length - term.length) / 15;

  return score;
}

function trimMiddle(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }

  const visibleEdgeLength = Math.max(1, Math.floor((maxLength - 1) / 2));
  return `${value.slice(0, visibleEdgeLength)}...${value.slice(-visibleEdgeLength)}`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
