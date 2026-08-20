import {
  bilibiliBridge,
  type CollectionCatalogPage,
  type CollectionItemsPage,
  type CollectionItemsRequest,
  type FavoriteFolderList,
  type FavoriteItemsPage,
  type FavoriteItemsRequest,
  type UploaderCollectionsRequest,
} from "../../infrastructure/bilibili";

/** Series are not part of the confirmed MVP; seasons and series must not be conflated. */
export const unsupportedReadonlyListKinds = ["series"] as const;

export const bilibiliReadonlyLibraryService = {
  listFavoriteFolders(): Promise<FavoriteFolderList> {
    return bilibiliBridge.listFavoriteFolders();
  },

  listFavoriteItems(request: FavoriteItemsRequest): Promise<FavoriteItemsPage> {
    return bilibiliBridge.listFavoriteItems(request);
  },

  listUploaderSeasons(
    request: UploaderCollectionsRequest,
  ): Promise<CollectionCatalogPage> {
    return bilibiliBridge.listUploaderCollections(request);
  },

  listSeasonItems(request: CollectionItemsRequest): Promise<CollectionItemsPage> {
    return bilibiliBridge.listCollectionItems(request);
  },
};
