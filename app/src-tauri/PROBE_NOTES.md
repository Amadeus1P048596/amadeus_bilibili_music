# Amadeus Rust/Tauri Bilibili capability probe

Date: 2026-08-11 (Asia/Shanghai)

This note records capability evidence for the current backend skeleton. Bilibili's web endpoints are not a stable public product contract, so a successful probe is evidence for this date and environment only.

## Implementation evidence

| Capability | Current implementation basis | Verification boundary |
| --- | --- | --- |
| Backend health | Local Tauri command contract | Local contract only |
| QR ticket generation | `GET passport.bilibili.com/x/passport-login/web/qrcode/generate` | Live response returned `code=0`, URL and a 32-character key; values were redacted |
| QR polling | `GET passport.bilibili.com/x/passport-login/web/qrcode/poll` | Live new-ticket poll returned `86101`; invalid ticket returned `86038`; authenticated callback is fixture-only because no user scan was performed |
| Video search | `GET api.bilibili.com/x/web-interface/wbi/search/type?search_type=video` | On 2026-08-12, a same-host/same-header synthetic-query comparison returned HTTP 412 from the legacy route and `code=0` with 20 results from this route; no user keyword, cookie or response body was recorded |
| Uploader search | Same current endpoint with `search_type=bili_user` | On 2026-08-12, a synthetic generic query returned `code=0` with 20 results; no user keyword, cookie or response body was recorded |
| Video parts | `GET api.bilibili.com/x/player/pagelist` | Live public video returned one part with `cid=62131` |
| Audio playback description | `GET api.bilibili.com/x/player/playurl` with `fnval=16` | Live public video returned DASH audio streams; URLs were not printed or saved |

Reference implementations inspected for endpoint shape, not treated as a stable Bilibili contract:

- yt-dlp Bilibili extractor: <https://github.com/yt-dlp/yt-dlp/blob/master/yt_dlp/extractor/bilibili.py>
- archived Bilibili API collection notice: <https://github.com/SocialSisterYi/bilibili-API-collect>
- current search-route snapshot used only as secondary evidence: <https://github.com/pskdje/bilibili-API-collect/blob/main/docs/search/search_request.md>

## Security boundary

- QR creation only returns the QR URL and one-time key; it never opens a browser.
- A successful QR callback is parsed in Rust. A whitelist of cookie fields is retained only in the process-memory `BilibiliState`.
- Cookie, CSRF material, refresh token, QR key, playback URLs and full remote responses are never logged or written to files by this implementation.
- Search, page and playback failures are typed errors. HTTP 412, verification vouchers, missing DASH audio and response-shape changes are not converted to empty results.

## Problem cards

### Problem #BILI-1

**Module:** Search endpoint drift and risk verification

**Missing information:** The live behavior reversed between the 2026-08-11 and 2026-08-12 probes: the legacy route changed from working for video to returning HTTP 412, while the current route changed from returning a verification voucher to returning results. One successful current probe does not establish a stable endpoint or explain every future HTTP 412.

**Checked:** Same-machine, same-header, synthetic-query comparison of both routes on 2026-08-12. The current route returned `code=0` for both video and uploader search without WBI signature parameters. The implementation now uses that route and preserves any future HTTP 412 as a typed HTTP status instead of guessing its cause.

**Need confirmation:** Observe the current route across authenticated use and later time windows. Only add signing, interactive verification or bounded retry after a failure mode is reproduced with evidence.

**Impact:** Reliable video search, uploader search and contract tests.

### Problem #BILI-2

**Module:** Authenticated QR completion and credential persistence

**Missing information:** A real authenticated QR callback was not exercised because that requires the user to scan. Secure persistence in Keychain/Windows Credential Manager is not implemented in this skeleton.

**Checked:** Waiting and expired live states; authenticated response parsing uses a synthetic fixture and stores credentials only in memory.

**Need confirmation:** Exercise a user-authorized scan, then select and validate the platform credential vault before adding persistence.

**Impact:** Login restoration and authenticated/high-quality endpoints.

### Problem #BILI-3

**Module:** Audio entitlement and quality

**Missing information:** Only an anonymous public DASH response was exercised. Logged-in quality, premium entitlement, region restrictions, URL refresh and long playback were not validated.

**Checked:** A public `(bvid, cid)` returned two DASH audio descriptions on 2026-08-11.

**Need confirmation:** Run the authenticated playback vertical slice without persisting media or exposing credentials.

**Impact:** High-quality playback and recovery behavior.

### Problem #APP-1

**Module:** Development window size

**Missing information:** Product window dimensions have not been reviewed.

**Checked:** Branding is changed to Amadeus while preserving the generated template's existing `800x600` development default.

**Need confirmation:** Set product dimensions during interaction design review.

**Impact:** Tauri window configuration and visual acceptance tests.
