import { describe, expect, it } from "vitest";
import { trustedBilibiliImageUrl } from "../trustedBilibiliImageUrl";

describe("trustedBilibiliImageUrl", () => {
  it.each([
    "https://hdslb.com/cover.jpg",
    "https://i0.hdslb.com/bfs/archive/cover.jpg",
    "https://biliimg.com/cover.webp",
    "https://article.biliimg.com/bfs/article/cover.png?size=large",
  ])("accepts a direct Bilibili HTTPS image URL: %s", (rawUrl) => {
    expect(trustedBilibiliImageUrl(rawUrl)).toBe(rawUrl);
  });

  it("normalizes a protocol-relative Bilibili image URL to HTTPS", () => {
    expect(trustedBilibiliImageUrl("//i0.hdslb.com/bfs/archive/cover.jpg"))
      .toBe("https://i0.hdslb.com/bfs/archive/cover.jpg");
  });

  it.each([
    "",
    "   ",
    "not a URL",
    "http://i0.hdslb.com/cover.jpg",
    "https://evilhdslb.com/cover.jpg",
    "https://hdslb.com.evil.example/cover.jpg",
    "https://biliimg.com.evil.example/cover.jpg",
    "https://user@i0.hdslb.com/cover.jpg",
    "https://i0.hdslb.com:8443/cover.jpg",
    "data:image/png;base64,AAAA",
  ])("rejects an untrusted image source without returning it: %s", (rawUrl) => {
    expect(trustedBilibiliImageUrl(rawUrl)).toBeNull();
  });
});
