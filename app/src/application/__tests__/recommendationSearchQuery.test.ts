import { describe, expect, it } from "vitest";

import { testTrack } from "../../domain/__tests__/fixtures";
import {
  recommendationSearchMetadataForTrack,
  recommendationSongIdentityForTitle,
} from "../recommendationSearchQuery";

describe("recommendationSearchMetadataForTrack", () => {
  it.each([
    ["许嵩&莫诗旎 《你若成风》", "许嵩&莫诗旎", "你若成风"],
    ["七朵组合《咏春》", "七朵组合", "咏春"],
    ["周杰伦 - 《晴天》", "周杰伦", "晴天"],
  ])("recognizes a bounded artist prefix before a book title", (title, artist, song) => {
    expect(recommendationSearchMetadataForTrack(withTitle(title))).toMatchObject({
      artistPrefix: artist,
      songTitle: song,
      queries: [
        { query: song, source: "song_title" },
        { query: `${artist} ${song}`, source: "artist_and_song" },
      ],
    });
  });

  it("orders artist, explicit style and pure-song queries without guessing uploader metadata", () => {
    const track = {
      ...withTitle("陈奕迅 - 《富士山下》【摇滚】"),
      bilibiliSnapshot: {
        ...withTitle("陈奕迅 - 《富士山下》【摇滚】").bilibiliSnapshot,
        uploaderName: "音乐搬运频道",
      },
    };

    expect(recommendationSearchMetadataForTrack(track)).toEqual({
      songTitle: "富士山下",
      artistPrefix: "陈奕迅",
      explicitStyle: "摇滚",
      queries: [
        { query: "富士山下", source: "song_title" },
        {
          query: "陈奕迅 富士山下 摇滚",
          source: "artist_style_and_song",
        },
      ],
    });
  });

  it("accepts a labeled style but does not infer an unlabeled unknown bracket tag", () => {
    expect(
      recommendationSearchMetadataForTrack(withTitle("《夜曲》 风格：氛围流行")),
    ).toMatchObject({ explicitStyle: "氛围流行" });
    expect(
      recommendationSearchMetadataForTrack(withTitle("《夜曲》【完整版】")),
    ).toMatchObject({ explicitStyle: null });
  });

  it("rejects a noisy or overlong prefix and falls back to song/title", () => {
    expect(
      recommendationSearchMetadataForTrack(
        withTitle("【合集/转载】这是一个很长很长且无法可靠识别为歌手的营销前缀《夜曲》"),
      ),
    ).toMatchObject({
      artistPrefix: null,
      songTitle: "夜曲",
      queries: [{ query: "夜曲", source: "song_title" }],
    });
    expect(
      recommendationSearchMetadataForTrack(withTitle("一段无法可靠拆分的现场录音")),
    ).toEqual({
      songTitle: "一段无法可靠拆分的现场录音",
      artistPrefix: null,
      explicitStyle: null,
      queries: [
        { query: "一段无法可靠拆分的现场录音", source: "video_title" },
      ],
    });
  });

  it("groups explicit covers by the same song title", () => {
    expect(recommendationSongIdentityForTitle("歌手甲《灰色头像》现场版"))
      .toBe("灰色头像");
    expect(recommendationSongIdentityForTitle("【翻唱】《灰色头像》"))
      .toBe("灰色头像");
  });
});

function withTitle(title: string) {
  const track = testTrack({ id: "seed:query:1", bvid: "BV1query", cid: "1" });
  return {
    ...track,
    bilibiliSnapshot: { ...track.bilibiliSnapshot, title },
  };
}
