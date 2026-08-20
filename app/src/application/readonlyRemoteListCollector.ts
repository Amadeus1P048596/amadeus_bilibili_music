import type {
  CollectionArchiveItem,
  CollectionItemsPage,
  CollectionItemsRequest,
  FavoriteItemsPage,
  FavoriteItemsRequest,
  FavoriteResourceItem,
} from "../infrastructure/bilibili";

export interface ReadonlyRemotePageReader {
  listFavoriteItems(request: FavoriteItemsRequest): Promise<FavoriteItemsPage>;
  listSeasonItems(request: CollectionItemsRequest): Promise<CollectionItemsPage>;
}

export interface FavoriteFolderRemoteList {
  readonly kind: "favorite_folder";
  readonly mediaId: number;
}

export interface UploaderSeasonRemoteList {
  readonly kind: "uploader_season";
  readonly uploaderMid: number;
  readonly seasonId: number;
}

export type ReadonlyRemoteListIdentity =
  | FavoriteFolderRemoteList
  | UploaderSeasonRemoteList;

export type ReadonlyRemoteListCollectionRequest =
  | (FavoriteFolderRemoteList & { readonly maxPages: number })
  | (UploaderSeasonRemoteList & { readonly maxPages: number });

export type ReadonlyRemoteListCollectionFailure =
  | {
      readonly kind: "invalid_remote_page_cap";
      readonly maxPages: number;
    }
  | {
      readonly kind: "remote_page_request_failed";
      readonly requestedPage: number;
      readonly error: unknown;
    }
  | {
      readonly kind: "remote_list_identity_mismatch";
      readonly requestedPage: number;
      readonly expectedIdentity: ReadonlyRemoteListIdentity;
      readonly actualIdentity: ReadonlyRemoteListIdentity;
    }
  | {
      readonly kind: "remote_page_sequence_violation";
      readonly requestedPage: number;
      readonly actualPage: number;
      readonly reason: "repeated_page" | "non_monotonic_page";
    }
  | {
      readonly kind: "invalid_remote_pagination_metadata";
      readonly page: number;
      readonly pageSize: number;
      readonly totalItems: number;
    }
  | {
      readonly kind: "empty_remote_page_with_more_expected";
      readonly page: number;
    }
  | {
      readonly kind: "remote_page_cap_exceeded";
      readonly maxPages: number;
      readonly nextPage: number;
    };

export interface FavoriteFolderReadPlan {
  readonly list: FavoriteFolderRemoteList;
  readonly pages: readonly FavoriteItemsPage[];
  readonly items: readonly FavoriteResourceItem[];
  readonly failure: ReadonlyRemoteListCollectionFailure | null;
}

export interface UploaderSeasonReadPlan {
  readonly list: UploaderSeasonRemoteList;
  readonly pages: readonly CollectionItemsPage[];
  readonly items: readonly CollectionArchiveItem[];
  readonly failure: ReadonlyRemoteListCollectionFailure | null;
}

export type ReadonlyRemoteListReadPlan =
  | FavoriteFolderReadPlan
  | UploaderSeasonReadPlan;

export function collectReadonlyRemoteList(
  reader: ReadonlyRemotePageReader,
  request: FavoriteFolderRemoteList & { readonly maxPages: number },
): Promise<FavoriteFolderReadPlan>;
export function collectReadonlyRemoteList(
  reader: ReadonlyRemotePageReader,
  request: UploaderSeasonRemoteList & { readonly maxPages: number },
): Promise<UploaderSeasonReadPlan>;
export function collectReadonlyRemoteList(
  reader: ReadonlyRemotePageReader,
  request: ReadonlyRemoteListCollectionRequest,
): Promise<ReadonlyRemoteListReadPlan>;
export async function collectReadonlyRemoteList(
  reader: ReadonlyRemotePageReader,
  request: ReadonlyRemoteListCollectionRequest,
): Promise<ReadonlyRemoteListReadPlan> {
  if (request.kind === "favorite_folder") {
    return collectFavoriteFolder(reader, request);
  }
  return collectUploaderSeason(reader, request);
}

async function collectFavoriteFolder(
  reader: ReadonlyRemotePageReader,
  request: FavoriteFolderRemoteList & { readonly maxPages: number },
): Promise<FavoriteFolderReadPlan> {
  const list: FavoriteFolderRemoteList = {
    kind: request.kind,
    mediaId: request.mediaId,
  };
  const pages: FavoriteItemsPage[] = [];
  const items: FavoriteResourceItem[] = [];
  const invalidCap = validatePageCap(request.maxPages);
  if (invalidCap) return { list, pages, items, failure: invalidCap };

  const seenPages = new Set<number>();
  for (let requestedPage = 1; requestedPage <= request.maxPages; requestedPage += 1) {
    let response: FavoriteItemsPage;
    try {
      response = await reader.listFavoriteItems({
        mediaId: request.mediaId,
        page: requestedPage,
      });
    } catch (error) {
      return {
        list,
        pages,
        items,
        failure: { kind: "remote_page_request_failed", requestedPage, error },
      };
    }

    const actualIdentity: FavoriteFolderRemoteList = {
      kind: "favorite_folder",
      mediaId: response.folder.mediaId,
    };
    if (actualIdentity.mediaId !== list.mediaId) {
      return {
        list,
        pages,
        items,
        failure: {
          kind: "remote_list_identity_mismatch",
          requestedPage,
          expectedIdentity: list,
          actualIdentity,
        },
      };
    }

    const pageFailure = validateRemotePageSequence(
      requestedPage,
      response.page,
      seenPages,
    );
    if (pageFailure) return { list, pages, items, failure: pageFailure };

    seenPages.add(response.page);
    pages.push(response);
    items.push(...response.items);

    if (!response.hasMore) return { list, pages, items, failure: null };
    if (response.items.length === 0) {
      return {
        list,
        pages,
        items,
        failure: {
          kind: "empty_remote_page_with_more_expected",
          page: response.page,
        },
      };
    }
    if (requestedPage === request.maxPages) {
      return {
        list,
        pages,
        items,
        failure: {
          kind: "remote_page_cap_exceeded",
          maxPages: request.maxPages,
          nextPage: requestedPage + 1,
        },
      };
    }
  }

  return { list, pages, items, failure: null };
}

async function collectUploaderSeason(
  reader: ReadonlyRemotePageReader,
  request: UploaderSeasonRemoteList & { readonly maxPages: number },
): Promise<UploaderSeasonReadPlan> {
  const list: UploaderSeasonRemoteList = {
    kind: request.kind,
    uploaderMid: request.uploaderMid,
    seasonId: request.seasonId,
  };
  const pages: CollectionItemsPage[] = [];
  const items: CollectionArchiveItem[] = [];
  const invalidCap = validatePageCap(request.maxPages);
  if (invalidCap) return { list, pages, items, failure: invalidCap };

  const seenPages = new Set<number>();
  for (let requestedPage = 1; requestedPage <= request.maxPages; requestedPage += 1) {
    let response: CollectionItemsPage;
    try {
      response = await reader.listSeasonItems({
        uploaderMid: request.uploaderMid,
        seasonId: request.seasonId,
        page: requestedPage,
      });
    } catch (error) {
      return {
        list,
        pages,
        items,
        failure: { kind: "remote_page_request_failed", requestedPage, error },
      };
    }

    const actualIdentity: UploaderSeasonRemoteList = {
      kind: "uploader_season",
      uploaderMid: response.collection.uploaderMid,
      seasonId: response.collection.seasonId,
    };
    if (
      actualIdentity.uploaderMid !== list.uploaderMid ||
      actualIdentity.seasonId !== list.seasonId
    ) {
      return {
        list,
        pages,
        items,
        failure: {
          kind: "remote_list_identity_mismatch",
          requestedPage,
          expectedIdentity: list,
          actualIdentity,
        },
      };
    }

    const pageFailure = validateRemotePageSequence(
      requestedPage,
      response.page,
      seenPages,
    );
    if (pageFailure) return { list, pages, items, failure: pageFailure };

    seenPages.add(response.page);
    pages.push(response);
    items.push(...response.items);

    if (!hasValidCollectionPagination(response)) {
      return {
        list,
        pages,
        items,
        failure: {
          kind: "invalid_remote_pagination_metadata",
          page: response.page,
          pageSize: response.pageSize,
          totalItems: response.totalItems,
        },
      };
    }

    const hasMore = response.page * response.pageSize < response.totalItems;
    if (!hasMore) return { list, pages, items, failure: null };
    if (response.items.length === 0) {
      return {
        list,
        pages,
        items,
        failure: {
          kind: "empty_remote_page_with_more_expected",
          page: response.page,
        },
      };
    }
    if (requestedPage === request.maxPages) {
      return {
        list,
        pages,
        items,
        failure: {
          kind: "remote_page_cap_exceeded",
          maxPages: request.maxPages,
          nextPage: requestedPage + 1,
        },
      };
    }
  }

  return { list, pages, items, failure: null };
}

function validatePageCap(
  maxPages: number,
): Extract<ReadonlyRemoteListCollectionFailure, { kind: "invalid_remote_page_cap" }> | null {
  return Number.isSafeInteger(maxPages) && maxPages > 0
    ? null
    : { kind: "invalid_remote_page_cap", maxPages };
}

function validateRemotePageSequence(
  requestedPage: number,
  actualPage: number,
  seenPages: ReadonlySet<number>,
): Extract<
  ReadonlyRemoteListCollectionFailure,
  { kind: "remote_page_sequence_violation" }
> | null {
  if (actualPage === requestedPage) return null;
  return {
    kind: "remote_page_sequence_violation",
    requestedPage,
    actualPage,
    reason: seenPages.has(actualPage) ? "repeated_page" : "non_monotonic_page",
  };
}

function hasValidCollectionPagination(page: CollectionItemsPage): boolean {
  return (
    Number.isSafeInteger(page.pageSize) &&
    page.pageSize > 0 &&
    Number.isSafeInteger(page.totalItems) &&
    page.totalItems >= 0
  );
}
