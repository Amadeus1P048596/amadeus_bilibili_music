import { describe, expect, it } from "vitest";

import { updateRemoteItemSelection } from "./remoteItemSelection";

describe("updateRemoteItemSelection", () => {
  it("keeps first-selection order across pages and ignores duplicate identity", () => {
    const first = updateRemoteItemSelection([], { identity: "page-2:b", item: "B" }, true);
    const second = updateRemoteItemSelection(first, { identity: "page-1:a", item: "A" }, true);
    const duplicate = updateRemoteItemSelection(second, { identity: "page-2:b", item: "new B" }, true);
    expect(duplicate).toEqual([
      { identity: "page-2:b", item: "B" },
      { identity: "page-1:a", item: "A" },
    ]);
  });

  it("removes by identity and appends a later re-selection", () => {
    const selected = [
      { identity: "a", item: "A" },
      { identity: "b", item: "B" },
    ];
    const removed = updateRemoteItemSelection(selected, selected[0], false);
    expect(updateRemoteItemSelection(removed, selected[0], true)).toEqual([
      { identity: "b", item: "B" },
      { identity: "a", item: "A" },
    ]);
  });
});
