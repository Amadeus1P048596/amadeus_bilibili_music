import { describe, expect, it } from "vitest";
import { testTrack } from "../../domain/__tests__/fixtures";

import {
  addPlaylistToAggregate,
  createMusicLibraryAggregate,
  importSearchTrackIntoPlaylist,
} from "../musicLibraryAggregate";
import {
  MusicLibrarySchemaValidationError,
  deserializeMusicLibraryAggregateV1,
  serializeMusicLibraryAggregateV1,
} from "../musicLibrarySchemaV1";

describe("MusicLibrary schema v1", () => {
  it("round-trips the serializable aggregate", () => {
    let aggregate = createMusicLibraryAggregate("liked");
    aggregate = addPlaylistToAggregate(aggregate, {
      id: "playlist-a",
      name: "通勤",
    });
    aggregate = importSearchTrackIntoPlaylist(aggregate, {
      playlistId: "playlist-a",
      entryId: "entry-a",
      track: testTrack({ id: "track-a", bvid: "BV1example", cid: "100" }),
    });

    expect(
      deserializeMusicLibraryAggregateV1(
        serializeMusicLibraryAggregateV1(aggregate),
      ),
    ).toEqual(aggregate);
  });

  it("projects only persistent fields and never exports temporary audio or credentials", () => {
    const aggregate = {
      ...createMusicLibraryAggregate("liked"),
      tracks: [
        {
          ...testTrack({ id: "track-a", bvid: "BV1example", cid: "100" }),
          audioUrl: "https://temporary.invalid/audio",
          baseUrl: "https://temporary.invalid/base",
          backupUrls: ["https://temporary.invalid/backup"],
          cookie: "secret",
          apiKey: "api-secret",
          authorization: "Bearer auth-secret",
          refreshToken: "refresh-secret",
          qrCodeKey: "qr-secret",
        },
      ],
    };

    const exported = serializeMusicLibraryAggregateV1(aggregate);
    expect(exported).not.toContain("audioUrl");
    expect(exported).not.toContain("temporary.invalid");
    expect(exported).not.toContain("cookie");
    expect(exported).not.toContain("secret");
    expect(exported).not.toContain("authorization");
    expect(exported).not.toContain("refreshToken");
    expect(exported).not.toContain("qrCodeKey");
  });

  it("rejects invalid schema versions and duplicate sources", () => {
    expect(() =>
      deserializeMusicLibraryAggregateV1(
        JSON.stringify({ schemaVersion: 2 }),
      ),
    ).toThrow(MusicLibrarySchemaValidationError);

    expect(() =>
      deserializeMusicLibraryAggregateV1(
        JSON.stringify({
          schemaVersion: 1,
          tracks: [
            testTrack({ id: "track-a", bvid: "BV1same", cid: "100" }),
            testTrack({ id: "track-b", bvid: "BV1same", cid: "100" }),
          ],
          playlists: [
            { id: "liked", kind: "liked", name: "我喜欢的音乐" },
          ],
          entries: [],
          recommendationBlocklist: { blockedTrackIds: [] },
        }),
      ),
    ).toThrow(MusicLibrarySchemaValidationError);
  });
});
