import { describe, expect, it } from "vitest";
import { createSearchHistoryStore, SEARCH_HISTORY_LIMIT } from "../searchHistoryStore";

function memoryStorage() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
}

describe("search history store", () => {
  it("normalizes, deduplicates and moves a repeated query to the front", () => {
    const store = createSearchHistoryStore(memoryStorage());
    store.record("  Ａｍａｄｅｕｓ  ");
    store.record("周杰伦");
    expect(store.record("amadeus")).toEqual(["amadeus", "周杰伦"]);
  });

  it("keeps the newest thirty entries and supports individual removal plus clear", () => {
    const store = createSearchHistoryStore(memoryStorage());
    for (let index = 0; index < SEARCH_HISTORY_LIMIT + 2; index += 1) store.record(`关键词 ${index}`);
    expect(store.read()).toHaveLength(SEARCH_HISTORY_LIMIT);
    expect(store.remove("关键词 31")).not.toContain("关键词 31");
    expect(store.clear()).toEqual([]);
  });

  it("fails closed when persisted data is corrupt", () => {
    expect(createSearchHistoryStore({ getItem: () => "not json", setItem: () => undefined }).read()).toEqual([]);
  });
});
