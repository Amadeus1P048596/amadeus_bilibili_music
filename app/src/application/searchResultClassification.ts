import type {
  VideoPage,
  VideoSearchItem,
} from "../infrastructure/bilibili";

export interface ClassifiedSearchSong {
  readonly video: VideoSearchItem;
  readonly page: VideoPage;
  readonly displayTitle: string;
}

export interface ClassifiedSearchAlbum {
  readonly video: VideoSearchItem;
  readonly pages: readonly VideoPage[];
  readonly totalDurationSeconds: number;
}

export interface ClassifiedVideoSearchResult {
  readonly songs: readonly ClassifiedSearchSong[];
  readonly album: ClassifiedSearchAlbum | null;
}

export function composeBilibiliTrackTitle(
  videoTitle: string,
  pageTitle: string,
  pageNumber: number,
): string {
  const normalizedVideoTitle = videoTitle.trim();
  const normalizedPageTitle = pageTitle.trim();
  if (
    !normalizedPageTitle ||
    normalizedPageTitle === normalizedVideoTitle ||
    normalizedPageTitle.toLocaleLowerCase() === `p${pageNumber}`.toLocaleLowerCase()
  ) {
    return normalizedVideoTitle;
  }
  return `${normalizedVideoTitle} · ${normalizedPageTitle}`;
}

export function classifyVideoSearchResult(
  video: VideoSearchItem,
  pages: readonly VideoPage[],
  query: string,
): ClassifiedVideoSearchResult {
  if (pages.length === 0) {
    return { songs: [], album: null };
  }
  if (pages.length === 1) {
    const page = pages[0];
    return {
      songs: [{
        video,
        page,
        displayTitle: composeBilibiliTrackTitle(
          video.title,
          page.part,
          page.page,
        ),
      }],
      album: null,
    };
  }

  const normalizedQuery = normalizeSearchText(query);
  const exactMatches = pages.filter(
    ({ part }) => normalizeSearchText(part) === normalizedQuery,
  );
  const matchedPages = exactMatches.length > 0
    ? exactMatches
    : pages.filter(({ part }) =>
        normalizedQuery.length > 0 &&
        normalizeSearchText(part).includes(normalizedQuery),
      );

  return {
    songs: matchedPages.map((page) => ({
      video,
      page,
      displayTitle: composeBilibiliTrackTitle(
        video.title,
        page.part,
        page.page,
      ),
    })),
    album: {
      video,
      pages,
      totalDurationSeconds: pages.reduce(
        (total, page) => total + page.durationSeconds,
        0,
      ),
    },
  };
}

function normalizeSearchText(value: string): string {
  return value.normalize("NFKC").trim().toLocaleLowerCase();
}
