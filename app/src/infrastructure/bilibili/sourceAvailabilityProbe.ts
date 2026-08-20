import { SourceAvailabilityProbeService } from "../../application/sourceAvailabilityProbe";
import { bilibiliBridge } from "./bridge";

export const bilibiliSourceAvailabilityProbe =
  new SourceAvailabilityProbeService(bilibiliBridge);
