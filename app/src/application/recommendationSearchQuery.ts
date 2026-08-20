import type { Track } from "../domain/track";

export type RecommendationSearchQuerySource =
  | "artist_style_and_song"
  | "artist_and_song"
  | "song_and_style"
  | "song_title"
  | "video_title";

export interface RecommendationSearchQuery {
  readonly query: string;
  readonly source: RecommendationSearchQuerySource;
}

export interface RecommendationSearchMetadata {
  readonly songTitle: string;
  readonly artistPrefix: string | null;
  readonly explicitStyle: string | null;
  readonly queries: readonly RecommendationSearchQuery[];
}

const BOOK_TITLE = /《([^《》]+)》/u;
const LABELED_STYLE = /(?:曲风|风格)\s*[:：]\s*([^|｜;；,，/／【】\[\]()（）]+)/iu;
const ARTIST_SEPARATOR = /\s+(?:-|–|—|:|：)\s*/u;
const ARTIST_EDGE_NOISE = /^[\p{P}\p{S}\s]+|[\p{P}\p{S}\s]+$/gu;
const ARTIST_STRUCTURE_NOISE = /[【】\[\]()（）《》|｜/／\r\n]/u;
const EXPLICIT_STYLE_WORDS = Object.freeze([
  "纯音乐",
  "民谣",
  "摇滚",
  "说唱",
  "古风",
  "电子",
  "爵士",
  "R&B",
] as const);
const STYLE_BOUNDARY = "\\s【】\\[\\]()（）|｜/／,，;；:：_\\-";

/** Uses only text explicitly present in the seed title; no artist/genre inference. */
export function recommendationSearchMetadataForTrack(
  track: Track,
): RecommendationSearchMetadata {
  return recommendationSearchMetadataForTitle(track.bilibiliSnapshot.title);
}

/** Extracts only title text that is explicit enough to group recommendation candidates. */
export function recommendationSearchMetadataForTitle(
  title: string,
): RecommendationSearchMetadata {
  const videoTitle = normalizeQueryPart(title);
  const bookStart = videoTitle.indexOf("《");
  const bookTitle = normalizeQueryPart(videoTitle.match(BOOK_TITLE)?.[1] ?? "");
  const separated = splitArtistAndSong(videoTitle);
  const songTitle = bookTitle || separated.songTitle || videoTitle;
  const artistPrefix = bookTitle
    ? reliableArtistPrefix(videoTitle.slice(0, bookStart))
    : separated.artistPrefix;
  const explicitStyle = explicitStyleInTitle(videoTitle);
  const suggestions: RecommendationSearchQuery[] = [];

  suggestions.push({
    query: songTitle,
    source: songTitle === videoTitle ? "video_title" : "song_title",
  });
  if ((artistPrefix || explicitStyle) && songTitle) {
    suggestions.push({
      query: [artistPrefix, songTitle, explicitStyle].filter(Boolean).join(" "),
      source: artistPrefix && explicitStyle
        ? "artist_style_and_song"
        : artistPrefix
          ? "artist_and_song"
          : "song_and_style",
    });
  }

  return {
    songTitle,
    artistPrefix,
    explicitStyle,
    queries: deduplicateQueries(suggestions).slice(0, 2),
  };
}

export function recommendationSongIdentityForTitle(title: string): string {
  return recommendationSearchMetadataForTitle(title).songTitle
    .normalize("NFKC")
    .toLocaleLowerCase("und");
}

function splitArtistAndSong(videoTitle: string): {
  readonly artistPrefix: string | null;
  readonly songTitle: string;
} {
  const separator = ARTIST_SEPARATOR.exec(videoTitle);
  if (!separator) return { artistPrefix: null, songTitle: "" };
  const artistPrefix = reliableArtistPrefix(
    videoTitle.slice(0, separator.index),
  );
  if (!artistPrefix) return { artistPrefix: null, songTitle: "" };
  return {
    artistPrefix,
    songTitle: normalizeQueryPart(
      videoTitle
        .slice(separator.index + separator[0].length)
        .replace(LABELED_STYLE, "")
        .replace(/[|｜;；,，/／]+$/u, ""),
    ),
  };
}

function reliableArtistPrefix(rawPrefix: string): string | null {
  const prefix = normalizeQueryPart(rawPrefix).replace(ARTIST_EDGE_NOISE, "");
  const characters = [...prefix];
  if (
    characters.length === 0 ||
    characters.length > 32 ||
    ARTIST_STRUCTURE_NOISE.test(prefix) ||
    !/[\p{L}\p{N}]/u.test(prefix) ||
    prefix.split(/\s+/u).length > 6
  ) {
    return null;
  }
  return prefix;
}

function explicitStyleInTitle(videoTitle: string): string | null {
  const labeled = normalizeQueryPart(videoTitle.match(LABELED_STYLE)?.[1] ?? "");
  if (labeled) return labeled;
  for (const style of EXPLICIT_STYLE_WORDS) {
    const escaped = style.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
    const standalone = new RegExp(
      `(?:^|[${STYLE_BOUNDARY}])${escaped}(?=$|[${STYLE_BOUNDARY}])`,
      "iu",
    );
    if (standalone.test(videoTitle)) return style;
  }
  return null;
}

function deduplicateQueries(
  suggestions: readonly RecommendationSearchQuery[],
): readonly RecommendationSearchQuery[] {
  const seen = new Set<string>();
  return suggestions.filter(({ query }) => {
    const key = query.normalize("NFKC").toLocaleLowerCase("und");
    if (!query || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function normalizeQueryPart(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/gu, " ");
}
