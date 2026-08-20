import {
  ReplacementSourceDiscoveryService,
  type ReplacementSourceGateway,
} from "../../application/replacementSourceDiscovery";
import { bilibiliBridge } from "./bridge";

export const bilibiliReplacementSourceGateway: ReplacementSourceGateway = {
  searchVideos: (request) => bilibiliBridge.searchVideos(request),
  async getVideoPages(request) {
    const result = await bilibiliBridge.getVideoPages(request);
    return {
      bvid: result.bvid,
      pages: result.pages.map(({ cid, page, part, durationSeconds }) => ({
        cid,
        page,
        part,
        durationSeconds,
      })),
    };
  },
};

export const bilibiliReplacementSourceDiscovery =
  new ReplacementSourceDiscoveryService(bilibiliReplacementSourceGateway);
