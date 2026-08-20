import { useCallback, useEffect, useRef, useState } from "react";

import type {
  CollectionCatalogPage,
  CollectionItemsPage,
  CollectionItemsRequest,
  FavoriteFolderList,
  FavoriteItemsPage,
  FavoriteItemsRequest,
  UploaderCollectionsRequest,
} from "../../infrastructure/bilibili";
import { type ActionableError, presentBilibiliError } from "./errorPresentation";
import { bilibiliReadonlyLibraryService } from "./readonlyLibraryService";

export type ReadonlyLoadState<T> =
  | { readonly phase: "idle" }
  | { readonly phase: "loading" }
  | { readonly phase: "success"; readonly data: T }
  | { readonly phase: "error"; readonly error: ActionableError };

export interface BilibiliReadonlyLibraryState {
  readonly favoriteFolders: ReadonlyLoadState<FavoriteFolderList>;
  readonly favoriteItems: ReadonlyLoadState<FavoriteItemsPage>;
  readonly uploaderSeasons: ReadonlyLoadState<CollectionCatalogPage>;
  readonly seasonItems: ReadonlyLoadState<CollectionItemsPage>;
}

const initialState: BilibiliReadonlyLibraryState = {
  favoriteFolders: { phase: "idle" },
  favoriteItems: { phase: "idle" },
  uploaderSeasons: { phase: "idle" },
  seasonItems: { phase: "idle" },
};

type RequestKey = keyof BilibiliReadonlyLibraryState;
type RequestGenerations = Record<RequestKey, number>;

const initialGenerations = (): RequestGenerations => ({
  favoriteFolders: 0,
  favoriteItems: 0,
  uploaderSeasons: 0,
  seasonItems: 0,
});

export function useBilibiliReadonlyLibrary(authenticated: boolean) {
  const [state, setState] = useState<BilibiliReadonlyLibraryState>(initialState);
  const generations = useRef<RequestGenerations>(initialGenerations());

  const beginRequest = useCallback((key: RequestKey): number => {
    const generation = generations.current[key] + 1;
    generations.current[key] = generation;
    return generation;
  }, []);

  const isCurrent = useCallback(
    (key: RequestKey, generation: number): boolean =>
      generations.current[key] === generation,
    [],
  );

  const refreshFavoriteFolders = useCallback(async () => {
    if (!authenticated) return;
    const generation = beginRequest("favoriteFolders");
    setState((current) => ({
      ...current,
      favoriteFolders: { phase: "loading" },
    }));
    try {
      const data = await bilibiliReadonlyLibraryService.listFavoriteFolders();
      if (!isCurrent("favoriteFolders", generation)) return;
      setState((current) => ({
        ...current,
        favoriteFolders: { phase: "success", data },
      }));
    } catch (error) {
      if (!isCurrent("favoriteFolders", generation)) return;
      setState((current) => ({
        ...current,
        favoriteFolders: { phase: "error", error: presentBilibiliError(error) },
      }));
    }
  }, [authenticated, beginRequest, isCurrent]);

  const loadFavoriteItems = useCallback(
    async (request: FavoriteItemsRequest) => {
      if (!authenticated) return;
      const generation = beginRequest("favoriteItems");
      setState((current) => ({
        ...current,
        favoriteItems: { phase: "loading" },
      }));
      try {
        const data = await bilibiliReadonlyLibraryService.listFavoriteItems(request);
        if (!isCurrent("favoriteItems", generation)) return;
        setState((current) => ({
          ...current,
          favoriteItems: { phase: "success", data },
        }));
      } catch (error) {
        if (!isCurrent("favoriteItems", generation)) return;
        setState((current) => ({
          ...current,
          favoriteItems: { phase: "error", error: presentBilibiliError(error) },
        }));
      }
    },
    [authenticated, beginRequest, isCurrent],
  );

  const loadUploaderSeasons = useCallback(
    async (request: UploaderCollectionsRequest) => {
      if (!authenticated) return;
      const generation = beginRequest("uploaderSeasons");
      setState((current) => ({
        ...current,
        uploaderSeasons: { phase: "loading" },
      }));
      try {
        const data = await bilibiliReadonlyLibraryService.listUploaderSeasons(request);
        if (!isCurrent("uploaderSeasons", generation)) return;
        setState((current) => ({
          ...current,
          uploaderSeasons: { phase: "success", data },
        }));
      } catch (error) {
        if (!isCurrent("uploaderSeasons", generation)) return;
        setState((current) => ({
          ...current,
          uploaderSeasons: { phase: "error", error: presentBilibiliError(error) },
        }));
      }
    },
    [authenticated, beginRequest, isCurrent],
  );

  const loadSeasonItems = useCallback(
    async (request: CollectionItemsRequest) => {
      if (!authenticated) return;
      const generation = beginRequest("seasonItems");
      setState((current) => ({
        ...current,
        seasonItems: { phase: "loading" },
      }));
      try {
        const data = await bilibiliReadonlyLibraryService.listSeasonItems(request);
        if (!isCurrent("seasonItems", generation)) return;
        setState((current) => ({
          ...current,
          seasonItems: { phase: "success", data },
        }));
      } catch (error) {
        if (!isCurrent("seasonItems", generation)) return;
        setState((current) => ({
          ...current,
          seasonItems: { phase: "error", error: presentBilibiliError(error) },
        }));
      }
    },
    [authenticated, beginRequest, isCurrent],
  );

  const reset = useCallback(() => {
    generations.current = {
      favoriteFolders: generations.current.favoriteFolders + 1,
      favoriteItems: generations.current.favoriteItems + 1,
      uploaderSeasons: generations.current.uploaderSeasons + 1,
      seasonItems: generations.current.seasonItems + 1,
    };
    setState(initialState);
  }, []);

  useEffect(() => {
    if (!authenticated) {
      reset();
      return;
    }
    void refreshFavoriteFolders();
  }, [authenticated, refreshFavoriteFolders, reset]);

  return {
    state,
    refreshFavoriteFolders,
    loadFavoriteItems,
    loadUploaderSeasons,
    loadSeasonItems,
    reset,
  };
}
