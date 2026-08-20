import type { VideoOwnerGateway } from "../../application/bulkVideoTrackImportPlanner";

import { bilibiliBridge } from "./bridge";

export const bilibiliVideoOwnerGateway: VideoOwnerGateway = {
  getVideoOwner(request) {
    return bilibiliBridge.getVideoOwner(request);
  },
};
