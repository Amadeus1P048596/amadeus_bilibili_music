use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc, Mutex, RwLock,
};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use reqwest::{header, header::HeaderMap, RequestBuilder};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use url::Url;
use zeroize::{Zeroize, ZeroizeOnDrop, Zeroizing};

use crate::credential::{
    system_credential_vault, CredentialFailureKind, CredentialService, CredentialVault,
    CredentialVaultError, SecretBytes,
};

use super::dto::{
    ApiEnvelope, AudioPlaybackInfo, AuthState, AuthStatus, BilibiliAccountProfile,
    CollectionArchiveItem, CollectionCatalogPage, CollectionItemsPage, CollectionSummary,
    FavoriteFolder, FavoriteFolderDetails, FavoriteFolderList, FavoriteItemsPage,
    FavoriteResourceItem, FavoriteResourceKind, MusicRankingResult, PlaylistUploader,
    QrGenerateData, QrLoginPollResult, QrLoginStatus, QrLoginTicket, QrPollData, RawAudioStream,
    RawCoinResult, RawCollectionArchive, RawCollectionCatalogData, RawCollectionItemsData,
    RawCollectionMeta, RawFavoriteFoldersData, RawFavoriteItemsData, RawFavoriteResource,
    RawMusicRankingData, RawNavData, RawPlaybackData, RawRelatedVideo, RawUploaderSearchItem,
    RawUploaderVideosData, RawVideoPage, RawVideoSearchItem, RawVideoViewData,
    RecommendationCandidate, RelatedVideoCandidates, RemoteItemAvailability, SearchData,
    SearchPage, UgcSeason, UgcSeasonEpisode, UgcSeasonSection, UploaderFollowResult,
    UploaderSearchItem, UploaderVideosPage, VideoCoinResult, VideoContextResult, VideoLikeResult,
    VideoOwnerResult, VideoPage, VideoPagesResult, VideoPartsHint, VideoSearchItem,
};
use super::error::{BilibiliError, CsrfFailureReason, VerificationEvidence};

const QR_GENERATE_URL: &str = "https://passport.bilibili.com/x/passport-login/web/qrcode/generate";
const QR_POLL_URL: &str = "https://passport.bilibili.com/x/passport-login/web/qrcode/poll";
const NAV_URL: &str = "https://api.bilibili.com/x/web-interface/nav";
const UPLOADER_VIDEOS_URL: &str = "https://api.bilibili.com/x/space/wbi/arc/search";
const SEARCH_URL: &str = "https://api.bilibili.com/x/web-interface/wbi/search/type";
const VIDEO_PAGES_URL: &str = "https://api.bilibili.com/x/player/pagelist";
const VIDEO_VIEW_URL: &str = "https://api.bilibili.com/x/web-interface/view";
const PLAY_URL: &str = "https://api.bilibili.com/x/player/playurl";
const FAVORITE_FOLDERS_URL: &str = "https://api.bilibili.com/x/v3/fav/folder/created/list-all";
const FAVORITE_ITEMS_URL: &str = "https://api.bilibili.com/x/v3/fav/resource/list";
const COLLECTION_CATALOG_URL: &str =
    "https://api.bilibili.com/x/polymer/web-space/seasons_series_list";
const COLLECTION_ITEMS_URL: &str =
    "https://api.bilibili.com/x/polymer/web-space/seasons_archives_list";
const VIDEO_LIKE_URL: &str = "https://api.bilibili.com/x/web-interface/archive/like";
const VIDEO_COIN_URL: &str = "https://api.bilibili.com/x/web-interface/coin/add";
const RELATION_MODIFY_URL: &str = "https://api.bilibili.com/x/relation/modify";
const RELATED_VIDEOS_URL: &str = "https://api.bilibili.com/x/web-interface/archive/related";
const MUSIC_RANKING_URL: &str = "https://api.bilibili.com/x/web-interface/ranking/v2";
pub(super) const BILIBILI_REFERER: &str = "https://www.bilibili.com/";
const CREDENTIAL_SCHEMA_VERSION: u32 = 1;
const FAVORITE_PAGE_SIZE: u32 = 20;
const COLLECTION_CATALOG_PAGE_SIZE: u32 = 20;
const COLLECTION_ITEMS_PAGE_SIZE: u32 = 30;
const UPLOADER_VIDEOS_PAGE_SIZE: u32 = 30;
const WBI_MIXIN_KEY_INDEX: [usize; 64] = [
    46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49, 33, 9, 42, 19, 29,
    28, 14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4, 22, 25,
    54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52,
];
// These are defensive client resource budgets, not Bilibili API field or response contracts.
pub(super) const BILIBILI_CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
const BILIBILI_REQUEST_TIMEOUT: Duration = Duration::from_secs(30);
const BILIBILI_MAX_RESPONSE_BODY_BYTES: usize = 8 * 1024 * 1024;
pub(super) const USER_AGENT: &str =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 \
     (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

pub struct BilibiliState {
    client: reqwest::Client,
    auth: Arc<BilibiliAuthState>,
    credentials: Arc<CredentialService>,
    auth_operation_lock: Arc<Mutex<()>>,
}

#[derive(Zeroize, ZeroizeOnDrop)]
struct BilibiliSession {
    cookie_header: String,
    refresh_token: Option<String>,
}

#[derive(Clone, Default, Zeroize, ZeroizeOnDrop)]
struct SessionCookieValues {
    sessdata: Option<String>,
    bili_jct: Option<String>,
    dede_user_id: Option<String>,
    dede_user_id_ck_md5: Option<String>,
    sid: Option<String>,
}

struct QrPollHttpResponse {
    body: Zeroizing<String>,
    session_cookies: SessionCookieValues,
}

#[derive(Serialize, Deserialize, Zeroize, ZeroizeOnDrop)]
#[serde(rename_all = "camelCase")]
struct StoredBilibiliCredential {
    schema_version: u32,
    cookie_header: String,
    refresh_token: Option<String>,
}

#[derive(Serialize)]
struct VideoLikeForm<'a> {
    bvid: &'a str,
    like: u8,
    csrf: &'a str,
}

#[derive(Serialize)]
struct VideoCoinForm<'a> {
    bvid: &'a str,
    multiply: u8,
    select_like: u8,
    csrf: &'a str,
}

// `re_src` is optional source attribution. No product source semantics are confirmed yet.
#[derive(Serialize)]
struct UploaderFollowForm<'a> {
    fid: u64,
    act: u8,
    csrf: &'a str,
}

#[derive(Clone, Copy)]
enum CredentialHealth {
    Restoring,
    Ready,
    NeedsRelogin,
    Failed(CredentialFailureKind),
}

struct BilibiliAuthState {
    session: RwLock<Option<BilibiliSession>>,
    session_epoch: AtomicU64,
    credential_health: RwLock<CredentialHealth>,
}

#[derive(Clone, Copy)]
pub(crate) struct AuthenticatedRequestContext {
    session_epoch: u64,
    had_session: bool,
}

impl BilibiliState {
    pub fn new() -> Self {
        Self::with_credential_vault(system_credential_vault())
    }

    fn with_credential_vault(vault: Box<dyn CredentialVault>) -> Self {
        let client = reqwest::Client::builder()
            .connect_timeout(BILIBILI_CONNECT_TIMEOUT)
            .timeout(BILIBILI_REQUEST_TIMEOUT)
            // Current API/passport calls have fixed HTTPS origins and no evidenced redirect need.
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .expect("static Bilibili HTTP client configuration must be valid");
        Self {
            client,
            auth: Arc::new(BilibiliAuthState {
                session: RwLock::new(None),
                session_epoch: AtomicU64::new(0),
                credential_health: RwLock::new(CredentialHealth::Restoring),
            }),
            credentials: Arc::new(CredentialService::new(vault)),
            auth_operation_lock: Arc::new(Mutex::new(())),
        }
    }

    pub async fn restore_session_from_vault(&self) {
        let credentials = Arc::clone(&self.credentials);
        let auth = Arc::clone(&self.auth);
        let operation_lock = Arc::clone(&self.auth_operation_lock);
        let restored = tauri::async_runtime::spawn_blocking(move || {
            let _operation = operation_lock
                .lock()
                .map_err(|_| CredentialVaultError::new(CredentialFailureKind::Unavailable))?;
            let stored = credentials.load()?;
            let session = stored.map(decode_stored_session).transpose()?;
            auth.replace_session(session)
                .map_err(|_| CredentialVaultError::new(CredentialFailureKind::Unavailable))?;
            auth.set_credential_health(CredentialHealth::Ready)
                .map_err(|_| CredentialVaultError::new(CredentialFailureKind::Unavailable))?;
            Ok::<(), CredentialVaultError>(())
        })
        .await;

        let failure = match restored {
            Ok(Ok(())) => return,
            Ok(Err(error)) => error.kind(),
            Err(_) => CredentialFailureKind::Unavailable,
        };
        let _ = self
            .auth
            .set_credential_health(CredentialHealth::Failed(failure));
        let _ = self.auth.replace_session(None);
    }

    pub fn auth_status(&self) -> Result<AuthStatus, BilibiliError> {
        self.auth.status()
    }

    pub(crate) fn authenticated_request_context(
        &self,
    ) -> Result<AuthenticatedRequestContext, BilibiliError> {
        self.auth.request_context()
    }

    pub(crate) async fn invalidate_expired_session(
        &self,
        context: AuthenticatedRequestContext,
    ) -> Result<bool, BilibiliError> {
        if !context.had_session {
            return Ok(false);
        }

        let credentials = Arc::clone(&self.credentials);
        let auth = Arc::clone(&self.auth);
        let operation_lock = Arc::clone(&self.auth_operation_lock);
        tauri::async_runtime::spawn_blocking(move || {
            let _operation = operation_lock
                .lock()
                .map_err(|_| CredentialVaultError::new(CredentialFailureKind::Unavailable))?;
            if auth.session_epoch.load(Ordering::Acquire) != context.session_epoch {
                return Ok(false);
            }

            auth.replace_session(None)
                .map_err(|_| CredentialVaultError::new(CredentialFailureKind::Unavailable))?;
            auth.set_credential_health(CredentialHealth::NeedsRelogin)
                .map_err(|_| CredentialVaultError::new(CredentialFailureKind::Unavailable))?;

            match credentials.delete() {
                Ok(()) => Ok(true),
                Err(error) => Err(error),
            }
        })
        .await
        .map_err(|_| {
            BilibiliError::credential_storage(
                "delete_invalid_session",
                CredentialFailureKind::Unavailable,
            )
        })?
        .map_err(|error| BilibiliError::credential_storage("delete_invalid_session", error.kind()))
    }

    pub async fn logout(&self) -> Result<AuthStatus, BilibiliError> {
        let credentials = Arc::clone(&self.credentials);
        let auth = Arc::clone(&self.auth);
        let operation_lock = Arc::clone(&self.auth_operation_lock);
        let deleted = tauri::async_runtime::spawn_blocking(move || {
            let _operation = operation_lock
                .lock()
                .map_err(|_| CredentialVaultError::new(CredentialFailureKind::Unavailable))?;
            let result = credentials.delete();
            auth.replace_session(None)
                .map_err(|_| CredentialVaultError::new(CredentialFailureKind::Unavailable))?;
            match result {
                Ok(()) => auth
                    .set_credential_health(CredentialHealth::Ready)
                    .map_err(|_| CredentialVaultError::new(CredentialFailureKind::Unavailable)),
                Err(error) => {
                    auth.set_credential_health(CredentialHealth::Failed(error.kind()))
                        .map_err(|_| {
                            CredentialVaultError::new(CredentialFailureKind::Unavailable)
                        })?;
                    Err(error)
                }
            }
        })
        .await
        .map_err(|_| {
            BilibiliError::credential_storage("delete", CredentialFailureKind::Unavailable)
        })?;
        deleted.map_err(|error| BilibiliError::credential_storage("delete", error.kind()))?;
        self.auth_status()
    }

    pub async fn create_qr_login(&self) -> Result<QrLoginTicket, BilibiliError> {
        let body = self
            .send_text(self.public_get(QR_GENERATE_URL), "qr_login_generation")
            .await?;
        parse_qr_ticket(&body)
    }

    pub async fn poll_qr_login(
        &self,
        qrcode_key: &str,
    ) -> Result<QrLoginPollResult, BilibiliError> {
        let qrcode_key = required_trimmed(qrcode_key, "qrcodeKey")?;
        let response = self
            .send_qr_poll(
                self.public_get(QR_POLL_URL)
                    .query(&[("qrcode_key", qrcode_key)]),
            )
            .await?;

        let parsed = parse_qr_poll(&response.body)?;
        if parsed.status == QrLoginStatus::Authenticated {
            let envelope: ApiEnvelope<QrPollData> = parse_json(&response.body, "qr_login_poll")?;
            let data = require_data(envelope, "qr_login_poll")?;
            let session = session_from_poll_response(
                &data.url,
                &data.refresh_token,
                &response.session_cookies,
            )?;
            self.persist_authenticated_session(session).await?;
        }
        Ok(parsed)
    }

    pub async fn search_videos(
        &self,
        keyword: &str,
        page: u32,
    ) -> Result<SearchPage<VideoSearchItem>, BilibiliError> {
        let keyword = required_trimmed(keyword, "keyword")?;
        let page = page.max(1);
        let body = self
            .send_text(
                self.authenticated_get(SEARCH_URL)?
                    .query(&[("search_type", "video")])
                    .query(&[("keyword", keyword)])
                    .query(&[("page", page)]),
                "video_search",
            )
            .await?;
        parse_video_search(&body)
    }

    pub async fn search_uploaders(
        &self,
        keyword: &str,
        page: u32,
    ) -> Result<SearchPage<UploaderSearchItem>, BilibiliError> {
        let keyword = required_trimmed(keyword, "keyword")?;
        let page = page.max(1);
        let body = self
            .send_text(
                self.authenticated_get(SEARCH_URL)?
                    .query(&[("search_type", "bili_user")])
                    .query(&[("keyword", keyword)])
                    .query(&[("page", page)]),
                "uploader_search",
            )
            .await?;
        parse_uploader_search(&body)
    }

    pub async fn music_ranking(&self) -> Result<MusicRankingResult, BilibiliError> {
        let body = self
            .send_text(
                self.public_get(MUSIC_RANKING_URL)
                    .header(
                        header::REFERER,
                        "https://www.bilibili.com/v/popular/rank/music",
                    )
                    .query(&[("rid", "3"), ("type", "all")]),
                "music_ranking",
            )
            .await?;
        parse_music_ranking(&body)
    }

    pub async fn current_account_profile(&self) -> Result<BilibiliAccountProfile, BilibiliError> {
        let cookie = self.required_cookie_header("account_profile")?;
        let body = self
            .send_text(
                request_with_cookie(self.public_get(NAV_URL), &cookie)?,
                "account_profile",
            )
            .await?;
        let data = parse_nav_data(&body, "account_profile")?;
        if !data.is_login || data.mid == 0 || data.uname.trim().is_empty() {
            return Err(BilibiliError::remote_authentication_required(
                "account_profile",
            ));
        }
        Ok(BilibiliAccountProfile {
            mid: data.mid,
            name: data.uname,
            avatar_url: data.face,
        })
    }

    pub async fn list_uploader_videos(
        &self,
        uploader_mid: u64,
        page: u32,
    ) -> Result<UploaderVideosPage, BilibiliError> {
        if uploader_mid == 0 {
            return Err(BilibiliError::invalid_input(
                "uploaderMid",
                "uploaderMid must be a positive integer",
            ));
        }
        let page = page.max(1);
        let nav_body = self
            .send_text(self.authenticated_get(NAV_URL)?, "uploader_videos_wbi_key")
            .await?;
        let nav = parse_nav_data(&nav_body, "uploader_videos_wbi_key")?;
        let mixin_key = wbi_mixin_key(&nav)?;
        let params = wbi_signed_uploader_video_params(uploader_mid, page, &mixin_key)?;
        let referer = format!("https://space.bilibili.com/{uploader_mid}/upload/video");
        let body = self
            .send_text(
                self.authenticated_get(UPLOADER_VIDEOS_URL)?
                    .header(header::REFERER, referer)
                    .query(&params),
                "uploader_videos",
            )
            .await?;
        parse_uploader_videos(&body, uploader_mid, page)
    }

    pub async fn get_video_pages(&self, bvid: &str) -> Result<VideoPagesResult, BilibiliError> {
        let bvid = required_trimmed(bvid, "bvid")?;
        let body = self
            .send_text(
                self.authenticated_get(VIDEO_PAGES_URL)?
                    .query(&[("bvid", bvid)]),
                "video_pages",
            )
            .await?;
        let envelope: ApiEnvelope<Vec<RawVideoPage>> = parse_json(&body, "video_pages")?;
        let pages = require_data(envelope, "video_pages")?
            .into_iter()
            .map(VideoPage::from)
            .collect();
        Ok(VideoPagesResult {
            bvid: bvid.to_owned(),
            pages,
        })
    }

    pub async fn get_video_owner(&self, bvid: &str) -> Result<VideoOwnerResult, BilibiliError> {
        let bvid = required_trimmed(bvid, "bvid")?;
        let body = self
            .send_text(
                self.authenticated_get(VIDEO_VIEW_URL)?
                    .query(&[("bvid", bvid)]),
                "video_owner",
            )
            .await?;
        parse_video_owner(&body, bvid)
    }

    pub async fn get_video_context(&self, bvid: &str) -> Result<VideoContextResult, BilibiliError> {
        let bvid = required_trimmed(bvid, "bvid")?;
        let body = self
            .send_text(
                self.authenticated_get(VIDEO_VIEW_URL)?
                    .query(&[("bvid", bvid)]),
                "video_context",
            )
            .await?;
        parse_video_context(&body, bvid)
    }

    pub async fn resolve_audio(
        &self,
        bvid: &str,
        cid: u64,
    ) -> Result<AudioPlaybackInfo, BilibiliError> {
        let bvid = required_trimmed(bvid, "bvid")?;
        if cid == 0 {
            return Err(BilibiliError::invalid_input(
                "cid",
                "cid must be greater than zero",
            ));
        }

        let referer = format!("https://www.bilibili.com/video/{bvid}");
        let body = self
            .send_text(
                self.authenticated_get(PLAY_URL)?
                    .header(header::REFERER, referer)
                    .query(&[("bvid", bvid)])
                    .query(&[("cid", cid)])
                    .query(&[("qn", 127_u32)])
                    .query(&[("fnval", 4048_u32)])
                    .query(&[("fourk", 1_u8)]),
                "audio_playback",
            )
            .await?;
        parse_audio_playback(&body, bvid, cid)
    }

    pub async fn set_video_like(
        &self,
        bvid: &str,
        liked: bool,
    ) -> Result<VideoLikeResult, BilibiliError> {
        let capability = "video_like";
        let bvid = required_trimmed(bvid, "bvid")?;
        let (cookie, csrf) = self.required_write_credentials(capability)?;
        let referer = format!("https://www.bilibili.com/video/{bvid}");
        let form = VideoLikeForm {
            bvid,
            like: if liked { 1 } else { 2 },
            csrf: csrf.as_str(),
        };
        let body = self
            .send_text(
                request_with_cookie(self.public_post(VIDEO_LIKE_URL), cookie.as_str())?
                    .header(header::REFERER, referer)
                    .form(&form),
                capability,
            )
            .await?;
        parse_write_acknowledgement(&body, capability)?;
        Ok(VideoLikeResult {
            bvid: bvid.to_owned(),
            liked,
        })
    }

    pub async fn coin_video(
        &self,
        bvid: &str,
        multiply: u8,
        also_like: bool,
    ) -> Result<VideoCoinResult, BilibiliError> {
        let capability = "video_coin";
        let bvid = required_trimmed(bvid, "bvid")?;
        let multiply = required_coin_multiply(multiply)?;
        let (cookie, csrf) = self.required_write_credentials(capability)?;
        let referer = format!("https://www.bilibili.com/video/{bvid}");
        let form = VideoCoinForm {
            bvid,
            multiply,
            select_like: u8::from(also_like),
            csrf: csrf.as_str(),
        };
        let body = self
            .send_text(
                request_with_cookie(self.public_post(VIDEO_COIN_URL), cookie.as_str())?
                    .header(header::REFERER, referer)
                    .form(&form),
                capability,
            )
            .await?;
        let data: RawCoinResult = parse_write_data(&body, capability)?;
        Ok(VideoCoinResult {
            bvid: bvid.to_owned(),
            requested_multiply: multiply,
            requested_like: also_like,
            like_applied: data.like,
        })
    }

    pub async fn set_uploader_follow(
        &self,
        uploader_mid: u64,
        following: bool,
    ) -> Result<UploaderFollowResult, BilibiliError> {
        let capability = "uploader_follow";
        required_positive_u64(uploader_mid, "uploaderMid")?;
        let (cookie, csrf) = self.required_write_credentials(capability)?;
        let form = UploaderFollowForm {
            fid: uploader_mid,
            act: if following { 1 } else { 2 },
            csrf: csrf.as_str(),
        };
        let body = self
            .send_text(
                request_with_cookie(self.public_post(RELATION_MODIFY_URL), cookie.as_str())?
                    .form(&form),
                capability,
            )
            .await?;
        parse_write_acknowledgement(&body, capability)?;
        Ok(UploaderFollowResult {
            uploader_mid,
            following,
        })
    }

    pub async fn related_videos(
        &self,
        seed_bvid: &str,
    ) -> Result<RelatedVideoCandidates, BilibiliError> {
        let capability = "related_videos";
        let seed_bvid = required_trimmed(seed_bvid, "seedBvid")?;
        let referer = format!("https://www.bilibili.com/video/{seed_bvid}");
        let body = self
            .send_text(
                self.authenticated_get(RELATED_VIDEOS_URL)?
                    .header(header::REFERER, referer)
                    .query(&[("bvid", seed_bvid)]),
                capability,
            )
            .await?;
        parse_related_videos(&body, seed_bvid)
    }

    pub async fn list_favorite_folders(&self) -> Result<FavoriteFolderList, BilibiliError> {
        let capability = "favorite_folders";
        let cookie = self.required_cookie_header(capability)?;
        let owner_mid = user_mid_from_cookie(&cookie, capability)?;
        let body = self
            .send_text(
                request_with_cookie(
                    self.public_get(FAVORITE_FOLDERS_URL)
                        .query(&[("up_mid", owner_mid)]),
                    &cookie,
                )?,
                capability,
            )
            .await?;
        parse_favorite_folders(&body, owner_mid)
    }

    pub async fn list_favorite_items(
        &self,
        media_id: u64,
        page: u32,
    ) -> Result<FavoriteItemsPage, BilibiliError> {
        let capability = "favorite_items";
        required_positive_u64(media_id, "mediaId")?;
        let page = required_page(page)?;
        let cookie = self.required_cookie_header(capability)?;
        let body = self
            .send_text(
                request_with_cookie(
                    self.public_get(FAVORITE_ITEMS_URL)
                        .query(&[("media_id", media_id)])
                        .query(&[("pn", page)])
                        .query(&[("ps", FAVORITE_PAGE_SIZE)])
                        .query(&[("order", "mtime"), ("type", "0"), ("platform", "web")]),
                    &cookie,
                )?,
                capability,
            )
            .await?;
        parse_favorite_items(&body, media_id, page)
    }

    pub async fn list_uploader_collections(
        &self,
        uploader_mid: u64,
        page: u32,
    ) -> Result<CollectionCatalogPage, BilibiliError> {
        let capability = "collection_catalog";
        required_positive_u64(uploader_mid, "uploaderMid")?;
        let page = required_page(page)?;
        let referer = format!("https://space.bilibili.com/{uploader_mid}/lists");
        let body = self
            .send_text(
                self.authenticated_get(COLLECTION_CATALOG_URL)?
                    .header(header::REFERER, referer)
                    .query(&[("mid", uploader_mid)])
                    .query(&[("page_num", page)])
                    .query(&[("page_size", COLLECTION_CATALOG_PAGE_SIZE)]),
                capability,
            )
            .await?;
        parse_collection_catalog(&body, uploader_mid)
    }

    pub async fn list_collection_items(
        &self,
        uploader_mid: u64,
        season_id: u64,
        page: u32,
    ) -> Result<CollectionItemsPage, BilibiliError> {
        let capability = "collection_items";
        required_positive_u64(uploader_mid, "uploaderMid")?;
        required_positive_u64(season_id, "seasonId")?;
        let page = required_page(page)?;
        let referer =
            format!("https://space.bilibili.com/{uploader_mid}/lists/{season_id}?type=season");
        let body = self
            .send_text(
                self.authenticated_get(COLLECTION_ITEMS_URL)?
                    .header(header::REFERER, referer)
                    .query(&[("mid", uploader_mid)])
                    .query(&[("season_id", season_id)])
                    .query(&[("sort_reverse", false)])
                    .query(&[("page_num", page)])
                    .query(&[("page_size", COLLECTION_ITEMS_PAGE_SIZE)]),
                capability,
            )
            .await?;
        parse_collection_items(&body, uploader_mid, season_id)
    }

    fn public_get(&self, url: &str) -> RequestBuilder {
        self.client
            .get(url)
            .header(header::USER_AGENT, USER_AGENT)
            .header(header::REFERER, BILIBILI_REFERER)
    }

    fn public_post(&self, url: &str) -> RequestBuilder {
        self.client
            .post(url)
            .header(header::USER_AGENT, USER_AGENT)
            .header(header::REFERER, BILIBILI_REFERER)
    }

    fn authenticated_get(&self, url: &str) -> Result<RequestBuilder, BilibiliError> {
        let request = self.public_get(url);
        match self.cookie_header()? {
            Some(cookie) => request_with_cookie(request, &cookie),
            None => Ok(request),
        }
    }

    async fn send_text(
        &self,
        request: RequestBuilder,
        capability: &'static str,
    ) -> Result<String, BilibiliError> {
        let response = request
            .send()
            .await
            .map_err(|_| BilibiliError::network(capability))?;
        let status = response.status();
        if !status.is_success() {
            return Err(BilibiliError::HttpStatus {
                capability,
                status: status.as_u16(),
            });
        }
        read_bounded_response_text(response, capability, BILIBILI_MAX_RESPONSE_BODY_BYTES).await
    }

    async fn send_qr_poll(
        &self,
        request: RequestBuilder,
    ) -> Result<QrPollHttpResponse, BilibiliError> {
        let response = request
            .send()
            .await
            .map_err(|_| BilibiliError::network("qr_login_poll"))?;
        let status = response.status();
        if !status.is_success() {
            return Err(BilibiliError::HttpStatus {
                capability: "qr_login_poll",
                status: status.as_u16(),
            });
        }
        let session_cookies = session_cookie_values_from_headers(response.headers())?;
        let body = Zeroizing::new(
            read_bounded_response_text(response, "qr_login_poll", BILIBILI_MAX_RESPONSE_BODY_BYTES)
                .await?,
        );
        Ok(QrPollHttpResponse {
            body,
            session_cookies,
        })
    }

    fn cookie_header(&self) -> Result<Option<Zeroizing<String>>, BilibiliError> {
        self.auth
            .session
            .read()
            .map(|session| {
                session
                    .as_ref()
                    .map(|value| Zeroizing::new(value.cookie_header.clone()))
            })
            .map_err(|_| BilibiliError::contract("session", "in-memory session lock was poisoned"))
    }

    fn required_cookie_header(
        &self,
        capability: &'static str,
    ) -> Result<Zeroizing<String>, BilibiliError> {
        self.cookie_header()?
            .ok_or_else(|| BilibiliError::authentication_required(capability))
    }

    fn required_write_credentials(
        &self,
        capability: &'static str,
    ) -> Result<(Zeroizing<String>, Zeroizing<String>), BilibiliError> {
        let cookie = self.required_cookie_header(capability)?;
        if cookie_value(cookie.as_str(), "SESSDATA").is_none() {
            return Err(BilibiliError::authentication_required(capability));
        }
        let csrf = csrf_from_cookie(cookie.as_str(), capability)?;
        Ok((cookie, csrf))
    }

    async fn persist_authenticated_session(
        &self,
        session: BilibiliSession,
    ) -> Result<(), BilibiliError> {
        let secret = encode_stored_session(&session)?;
        let credentials = Arc::clone(&self.credentials);
        let auth = Arc::clone(&self.auth);
        let operation_lock = Arc::clone(&self.auth_operation_lock);
        let saved = tauri::async_runtime::spawn_blocking(move || {
            let _operation = operation_lock
                .lock()
                .map_err(|_| CredentialVaultError::new(CredentialFailureKind::Unavailable))?;
            credentials.save_and_verify(secret)?;
            auth.replace_session(Some(session))
                .map_err(|_| CredentialVaultError::new(CredentialFailureKind::Unavailable))?;
            auth.set_credential_health(CredentialHealth::Ready)
                .map_err(|_| CredentialVaultError::new(CredentialFailureKind::Unavailable))
        })
        .await
        .map_err(|_| {
            BilibiliError::credential_storage("save", CredentialFailureKind::Unavailable)
        })?;
        saved.map_err(|error| BilibiliError::credential_storage("save", error.kind()))
    }
}

impl BilibiliAuthState {
    fn replace_session(&self, session: Option<BilibiliSession>) -> Result<(), ()> {
        let mut current = self.session.write().map_err(|_| ())?;
        *current = session;
        self.session_epoch.fetch_add(1, Ordering::Release);
        Ok(())
    }

    fn request_context(&self) -> Result<AuthenticatedRequestContext, BilibiliError> {
        let session = self.session.read().map_err(|_| {
            BilibiliError::contract("session", "in-memory session lock was poisoned")
        })?;
        Ok(AuthenticatedRequestContext {
            session_epoch: self.session_epoch.load(Ordering::Acquire),
            had_session: session.is_some(),
        })
    }

    fn set_credential_health(&self, health: CredentialHealth) -> Result<(), ()> {
        let mut current = self.credential_health.write().map_err(|_| ())?;
        *current = health;
        Ok(())
    }

    fn status(&self) -> Result<AuthStatus, BilibiliError> {
        if self
            .session
            .read()
            .map_err(|_| BilibiliError::contract("session", "in-memory session lock was poisoned"))?
            .is_some()
        {
            return Ok(AuthStatus {
                authenticated: true,
                state: AuthState::Authenticated,
            });
        }

        let state = match *self.credential_health.read().map_err(|_| {
            BilibiliError::contract("session", "credential health lock was poisoned")
        })? {
            CredentialHealth::Restoring => AuthState::Restoring,
            CredentialHealth::Ready => AuthState::SignedOut,
            CredentialHealth::NeedsRelogin => AuthState::NeedsRelogin,
            CredentialHealth::Failed(
                CredentialFailureKind::Corrupt | CredentialFailureKind::UnsupportedVersion,
            ) => AuthState::NeedsRelogin,
            CredentialHealth::Failed(_) => AuthState::CredentialUnavailable,
        };
        Ok(AuthStatus {
            authenticated: false,
            state,
        })
    }
}

async fn read_bounded_response_text(
    mut response: reqwest::Response,
    capability: &'static str,
    max_body_bytes: usize,
) -> Result<String, BilibiliError> {
    if response
        .content_length()
        .is_some_and(|length| length > max_body_bytes as u64)
    {
        return Err(BilibiliError::response_too_large(capability));
    }

    let initial_capacity = response
        .content_length()
        .and_then(|length| usize::try_from(length).ok())
        .unwrap_or_default()
        .min(max_body_bytes);
    let mut body = Vec::with_capacity(initial_capacity);
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| BilibiliError::network(capability))?
    {
        if chunk.len() > max_body_bytes.saturating_sub(body.len()) {
            return Err(BilibiliError::response_too_large(capability));
        }
        body.extend_from_slice(&chunk);
    }

    String::from_utf8(body).map_err(|_| {
        BilibiliError::contract(capability, "Bilibili response body was not valid UTF-8")
    })
}

fn encode_stored_session(session: &BilibiliSession) -> Result<SecretBytes, BilibiliError> {
    let stored = StoredBilibiliCredential {
        schema_version: CREDENTIAL_SCHEMA_VERSION,
        cookie_header: session.cookie_header.clone(),
        refresh_token: session.refresh_token.clone(),
    };
    serde_json::to_vec(&stored)
        .map(SecretBytes::new)
        .map_err(|_| BilibiliError::credential_storage("encode", CredentialFailureKind::Corrupt))
}

fn decode_stored_session(secret: SecretBytes) -> Result<BilibiliSession, CredentialVaultError> {
    let stored: StoredBilibiliCredential = serde_json::from_slice(secret.expose())
        .map_err(|_| CredentialVaultError::new(CredentialFailureKind::Corrupt))?;
    if stored.schema_version != CREDENTIAL_SCHEMA_VERSION {
        return Err(CredentialVaultError::new(
            CredentialFailureKind::UnsupportedVersion,
        ));
    }
    if stored.cookie_header.trim().is_empty() {
        return Err(CredentialVaultError::new(CredentialFailureKind::Corrupt));
    }
    Ok(BilibiliSession {
        cookie_header: stored.cookie_header.clone(),
        refresh_token: stored.refresh_token.clone(),
    })
}

fn request_with_cookie(
    request: RequestBuilder,
    cookie: &str,
) -> Result<RequestBuilder, BilibiliError> {
    let mut value = header::HeaderValue::from_bytes(cookie.as_bytes()).map_err(|_| {
        BilibiliError::contract("session", "stored cookie was not a valid HTTP header")
    })?;
    value.set_sensitive(true);
    Ok(request.header(header::COOKIE, value))
}

fn user_mid_from_cookie(cookie: &str, capability: &'static str) -> Result<u64, BilibiliError> {
    cookie_value(cookie, "DedeUserID")
        .and_then(|value| value.parse::<u64>().ok())
        .filter(|mid| *mid > 0)
        .ok_or_else(|| BilibiliError::CapabilityUnavailable {
            capability,
            reason: "The authenticated session did not contain a valid DedeUserID required to list the current user's favorite folders"
                .to_owned(),
        })
}

fn cookie_value<'a>(cookie: &'a str, target_name: &str) -> Option<&'a str> {
    cookie.split(';').find_map(|part| {
        let (name, value) = part.trim().split_once('=')?;
        (name == target_name).then_some(value)
    })
}

fn csrf_from_cookie(
    cookie: &str,
    capability: &'static str,
) -> Result<Zeroizing<String>, BilibiliError> {
    cookie_value(cookie, "bili_jct")
        .filter(|value| !value.is_empty())
        .map(|value| Zeroizing::new(value.to_owned()))
        .ok_or_else(|| BilibiliError::csrf(capability, CsrfFailureReason::Missing))
}

fn required_positive_u64(value: u64, field: &'static str) -> Result<u64, BilibiliError> {
    if value == 0 {
        Err(BilibiliError::invalid_input(
            field,
            "value must be greater than zero",
        ))
    } else {
        Ok(value)
    }
}

fn required_page(page: u32) -> Result<u32, BilibiliError> {
    if page == 0 {
        Err(BilibiliError::invalid_input(
            "page",
            "page must be greater than zero",
        ))
    } else {
        Ok(page)
    }
}

fn required_coin_multiply(multiply: u8) -> Result<u8, BilibiliError> {
    if matches!(multiply, 1 | 2) {
        Ok(multiply)
    } else {
        Err(BilibiliError::invalid_input(
            "multiply",
            "multiply must be 1 or 2",
        ))
    }
}

fn required_trimmed<'a>(value: &'a str, field: &'static str) -> Result<&'a str, BilibiliError> {
    let value = value.trim();
    if value.is_empty() {
        Err(BilibiliError::invalid_input(
            field,
            "value must not be empty",
        ))
    } else {
        Ok(value)
    }
}

fn parse_json<T: DeserializeOwned>(
    body: &str,
    capability: &'static str,
) -> Result<T, BilibiliError> {
    serde_json::from_str(body).map_err(|_| {
        BilibiliError::contract(
            capability,
            "response was not valid JSON for the expected contract",
        )
    })
}

fn require_data<T>(envelope: ApiEnvelope<T>, capability: &'static str) -> Result<T, BilibiliError> {
    if envelope.code == -101 {
        return Err(BilibiliError::remote_authentication_required(capability));
    }
    if envelope.code != 0 {
        return Err(BilibiliError::Remote {
            capability,
            code: envelope.code,
            message: envelope.message,
        });
    }
    envelope
        .data
        .ok_or_else(|| BilibiliError::contract(capability, "successful response omitted data"))
}

fn parse_qr_ticket(body: &str) -> Result<QrLoginTicket, BilibiliError> {
    let envelope: ApiEnvelope<QrGenerateData> = parse_json(body, "qr_login_generation")?;
    let data = require_data(envelope, "qr_login_generation")?;
    if data.url.is_empty() || data.qrcode_key.is_empty() {
        return Err(BilibiliError::contract(
            "qr_login_generation",
            "QR response omitted url or qrcode_key",
        ));
    }
    Ok(QrLoginTicket {
        url: data.url,
        qrcode_key: data.qrcode_key,
    })
}

fn parse_qr_poll(body: &str) -> Result<QrLoginPollResult, BilibiliError> {
    let envelope: ApiEnvelope<QrPollData> = parse_json(body, "qr_login_poll")?;
    let data = require_data(envelope, "qr_login_poll")?;
    let status = match data.code {
        0 => QrLoginStatus::Authenticated,
        86101 => QrLoginStatus::WaitingForScan,
        86090 => QrLoginStatus::WaitingForConfirmation,
        86038 => QrLoginStatus::Expired,
        code => {
            return Err(BilibiliError::ContractChanged {
                capability: "qr_login_poll",
                message: format!("unrecognized QR poll status code: {code}"),
            });
        }
    };
    Ok(QrLoginPollResult {
        status,
        message: data.message.clone(),
        authenticated: status == QrLoginStatus::Authenticated,
    })
}

fn parse_nav_data(body: &str, capability: &'static str) -> Result<RawNavData, BilibiliError> {
    let envelope: ApiEnvelope<RawNavData> = parse_json(body, capability)?;
    require_data(envelope, capability)
}

fn wbi_mixin_key(nav: &RawNavData) -> Result<String, BilibiliError> {
    let raw_key = [nav.wbi_img.img_url.as_str(), nav.wbi_img.sub_url.as_str()]
        .into_iter()
        .map(wbi_image_key)
        .collect::<Result<String, _>>()?;
    let characters: Vec<char> = raw_key.chars().collect();
    if characters.len() < WBI_MIXIN_KEY_INDEX.len() {
        return Err(BilibiliError::contract(
            "uploader_videos_wbi_key",
            "Wbi image keys were shorter than the documented mixin table",
        ));
    }
    Ok(WBI_MIXIN_KEY_INDEX
        .iter()
        .take(32)
        .map(|index| characters[*index])
        .collect())
}

fn wbi_image_key(value: &str) -> Result<String, BilibiliError> {
    let url = Url::parse(value).map_err(|_| {
        BilibiliError::contract("uploader_videos_wbi_key", "Wbi image key URL was invalid")
    })?;
    let file_name = url
        .path_segments()
        .and_then(Iterator::last)
        .and_then(|segment| segment.split('.').next())
        .filter(|segment| !segment.is_empty())
        .ok_or_else(|| {
            BilibiliError::contract(
                "uploader_videos_wbi_key",
                "Wbi image key URL omitted a key filename",
            )
        })?;
    Ok(file_name.to_owned())
}

fn wbi_signed_uploader_video_params(
    uploader_mid: u64,
    page: u32,
    mixin_key: &str,
) -> Result<Vec<(String, String)>, BilibiliError> {
    let wts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| {
            BilibiliError::contract("uploader_videos", "system clock preceded Unix epoch")
        })?
        .as_secs();
    let mut params = vec![
        ("keyword".to_owned(), String::new()),
        ("mid".to_owned(), uploader_mid.to_string()),
        ("order".to_owned(), "pubdate".to_owned()),
        ("pn".to_owned(), page.to_string()),
        ("ps".to_owned(), UPLOADER_VIDEOS_PAGE_SIZE.to_string()),
        ("tid".to_owned(), "0".to_owned()),
        ("wts".to_owned(), wts.to_string()),
    ];
    params.sort_by(|left, right| left.0.cmp(&right.0));
    for (_, value) in &mut params {
        value.retain(|character| !matches!(character, '!' | '\'' | '(' | ')' | '*'));
    }
    let encoded = url::form_urlencoded::Serializer::new(String::new())
        .extend_pairs(
            params
                .iter()
                .map(|(key, value)| (key.as_str(), value.as_str())),
        )
        .finish();
    let signature = format!("{:x}", md5::compute(format!("{encoded}{mixin_key}")));
    params.push(("w_rid".to_owned(), signature));
    Ok(params)
}

fn parse_uploader_videos(
    body: &str,
    requested_uploader_mid: u64,
    requested_page: u32,
) -> Result<UploaderVideosPage, BilibiliError> {
    let capability = "uploader_videos";
    let envelope: ApiEnvelope<RawUploaderVideosData> = parse_json(body, capability)?;
    require_read_success(&envelope, capability)?;
    let data = envelope
        .data
        .ok_or_else(|| BilibiliError::contract(capability, "successful response omitted data"))?;
    if data.page.pn != requested_page || data.page.ps == 0 {
        return Err(BilibiliError::contract(
            capability,
            "uploader video response pagination did not match the request",
        ));
    }
    let total_pages = data.page.count.div_ceil(u64::from(data.page.ps));
    let total_pages = u32::try_from(total_pages).map_err(|_| {
        BilibiliError::contract(capability, "uploader video page count exceeded u32")
    })?;
    Ok(UploaderVideosPage {
        uploader_mid: requested_uploader_mid,
        page: data.page.pn,
        page_size: data.page.ps,
        total_items: data.page.count,
        total_pages,
        items: data.list.vlist.into_iter().map(Into::into).collect(),
    })
}

fn session_from_poll_response(
    callback_url: &str,
    refresh_token: &str,
    response_cookies: &SessionCookieValues,
) -> Result<BilibiliSession, BilibiliError> {
    let callback = Url::parse(callback_url).map_err(|_| {
        BilibiliError::contract(
            "qr_login_poll",
            "authenticated response contained an invalid callback URL",
        )
    })?;
    let mut callback_cookies = SessionCookieValues::default();
    for (name, value) in callback.query_pairs() {
        callback_cookies.insert(name.as_ref(), value.as_ref())?;
    }
    callback_cookies.merge(response_cookies)?;
    if callback_cookies.sessdata.is_none() {
        return Err(BilibiliError::contract(
            "qr_login_poll",
            "authenticated response omitted SESSDATA",
        ));
    }
    Ok(BilibiliSession {
        cookie_header: callback_cookies.to_cookie_header(),
        refresh_token: (!refresh_token.is_empty()).then(|| refresh_token.to_owned()),
    })
}

fn session_cookie_values_from_headers(
    headers: &HeaderMap,
) -> Result<SessionCookieValues, BilibiliError> {
    let mut cookies = SessionCookieValues::default();
    for header_value in headers.get_all(header::SET_COOKIE) {
        let header_value = header_value.to_str().map_err(|_| {
            BilibiliError::contract(
                "qr_login_poll",
                "authenticated response contained an invalid Set-Cookie header",
            )
        })?;
        let Some(cookie_pair) = header_value.split(';').next() else {
            continue;
        };
        let Some((name, value)) = cookie_pair.trim().split_once('=') else {
            return Err(BilibiliError::contract(
                "qr_login_poll",
                "authenticated response contained a malformed Set-Cookie header",
            ));
        };
        cookies.insert(name.trim(), value.trim())?;
    }
    Ok(cookies)
}

impl SessionCookieValues {
    fn insert(&mut self, name: &str, value: &str) -> Result<(), BilibiliError> {
        let destination = match name {
            "SESSDATA" => &mut self.sessdata,
            "bili_jct" => &mut self.bili_jct,
            "DedeUserID" => &mut self.dede_user_id,
            "DedeUserID__ckMd5" => &mut self.dede_user_id_ck_md5,
            "sid" => &mut self.sid,
            _ => return Ok(()),
        };
        if destination
            .as_deref()
            .is_some_and(|existing| existing != value)
        {
            return Err(BilibiliError::contract(
                "qr_login_poll",
                "authenticated response contained conflicting session cookie values",
            ));
        }
        if destination.is_none() {
            *destination = Some(value.to_owned());
        }
        Ok(())
    }

    fn merge(&mut self, other: &Self) -> Result<(), BilibiliError> {
        for (name, value) in [
            ("SESSDATA", other.sessdata.as_deref()),
            ("bili_jct", other.bili_jct.as_deref()),
            ("DedeUserID", other.dede_user_id.as_deref()),
            ("DedeUserID__ckMd5", other.dede_user_id_ck_md5.as_deref()),
            ("sid", other.sid.as_deref()),
        ] {
            if let Some(value) = value {
                self.insert(name, value)?;
            }
        }
        Ok(())
    }

    fn to_cookie_header(&self) -> String {
        [
            ("SESSDATA", self.sessdata.as_deref()),
            ("bili_jct", self.bili_jct.as_deref()),
            ("DedeUserID", self.dede_user_id.as_deref()),
            ("DedeUserID__ckMd5", self.dede_user_id_ck_md5.as_deref()),
            ("sid", self.sid.as_deref()),
        ]
        .into_iter()
        .filter_map(|(name, value)| value.map(|value| format!("{name}={value}")))
        .collect::<Vec<_>>()
        .join("; ")
    }
}

fn parse_video_search(body: &str) -> Result<SearchPage<VideoSearchItem>, BilibiliError> {
    let envelope: ApiEnvelope<SearchData<RawVideoSearchItem>> = parse_json(body, "video_search")?;
    let data = require_data(envelope, "video_search")?;
    let items = require_search_results(
        data.result,
        data.v_voucher,
        data.num_results,
        "video_search",
    )?;
    Ok(SearchPage {
        source: "bilibili_web_search",
        page: data.page,
        page_size: data.pagesize,
        total_results: data.num_results,
        total_pages: data.num_pages,
        items: items.into_iter().map(VideoSearchItem::from).collect(),
    })
}

fn parse_music_ranking(body: &str) -> Result<MusicRankingResult, BilibiliError> {
    let capability = "music_ranking";
    let envelope: ApiEnvelope<RawMusicRankingData> = parse_json(body, capability)?;
    let data = require_data(envelope, capability)?;
    let mut items = Vec::with_capacity(data.list.len());
    for item in data.list {
        if item.bvid.trim().is_empty()
            || item.aid == 0
            || item.title.trim().is_empty()
            || item.owner.mid == 0
            || item.owner.name.trim().is_empty()
        {
            return Err(BilibiliError::contract(
                capability,
                "music ranking item identity is incomplete",
            ));
        }
        items.push(VideoSearchItem {
            bvid: item.bvid,
            aid: item.aid,
            title: item.title,
            uploader_name: item.owner.name,
            uploader_mid: item.owner.mid,
            duration_text: format_duration_seconds(item.duration),
            cover_url: https_media_url(item.pic),
            description: item.desc,
            published_at: item.pubdate,
        });
    }
    if items.is_empty() {
        return Err(BilibiliError::contract(
            capability,
            "music ranking returned no videos",
        ));
    }
    Ok(MusicRankingResult { items })
}

fn format_duration_seconds(seconds: u64) -> String {
    let hours = seconds / 3600;
    let minutes = (seconds % 3600) / 60;
    let seconds = seconds % 60;
    if hours > 0 {
        format!("{hours}:{minutes:02}:{seconds:02}")
    } else {
        format!("{minutes:02}:{seconds:02}")
    }
}

fn https_media_url(value: String) -> String {
    if let Some(path) = value.strip_prefix("http://") {
        format!("https://{path}")
    } else if value.starts_with("//") {
        format!("https:{value}")
    } else {
        value
    }
}

fn parse_uploader_search(body: &str) -> Result<SearchPage<UploaderSearchItem>, BilibiliError> {
    let envelope: ApiEnvelope<SearchData<RawUploaderSearchItem>> =
        parse_json(body, "uploader_search")?;
    let data = require_data(envelope, "uploader_search")?;
    let items = require_search_results(
        data.result,
        data.v_voucher,
        data.num_results,
        "uploader_search",
    )?;
    Ok(SearchPage {
        source: "bilibili_web_search",
        page: data.page,
        page_size: data.pagesize,
        total_results: data.num_results,
        total_pages: data.num_pages,
        items: items.into_iter().map(UploaderSearchItem::from).collect(),
    })
}

fn parse_video_owner(body: &str, requested_bvid: &str) -> Result<VideoOwnerResult, BilibiliError> {
    let capability = "video_owner";
    let envelope: ApiEnvelope<RawVideoViewData> = parse_json(body, capability)?;
    let data = require_data(envelope, capability)?;
    if data.bvid != requested_bvid {
        return Err(BilibiliError::contract(
            capability,
            "video response bvid did not match the request",
        ));
    }
    if data.owner.mid == 0 || data.owner.name.trim().is_empty() {
        return Err(BilibiliError::contract(
            capability,
            "video response omitted a valid owner identity",
        ));
    }
    Ok(VideoOwnerResult {
        bvid: data.bvid,
        owner: PlaylistUploader {
            mid: data.owner.mid,
            name: data.owner.name,
            avatar_url: data.owner.face,
        },
    })
}

fn parse_video_context(
    body: &str,
    requested_bvid: &str,
) -> Result<VideoContextResult, BilibiliError> {
    let capability = "video_context";
    let envelope: ApiEnvelope<RawVideoViewData> = parse_json(body, capability)?;
    let data = require_data(envelope, capability)?;
    if data.bvid != requested_bvid
        || data.aid == 0
        || data.owner.mid == 0
        || data.title.trim().is_empty()
        || data.owner.name.trim().is_empty()
        || data.pages.is_empty()
    {
        return Err(BilibiliError::contract(
            capability,
            "video context identity is incomplete",
        ));
    }
    let video = VideoSearchItem {
        bvid: data.bvid,
        aid: data.aid,
        title: data.title,
        uploader_name: data.owner.name,
        uploader_mid: data.owner.mid,
        duration_text: format_duration_seconds(data.duration),
        cover_url: https_media_url(data.pic),
        description: data.desc,
        published_at: data.pubdate,
    };
    let pages = data.pages.into_iter().map(VideoPage::from).collect();
    let season = data.ugc_season.map(|season| UgcSeason {
        id: season.id,
        title: season.title,
        cover_url: https_media_url(season.cover),
        description: season.intro,
        owner_mid: season.mid,
        sections: season
            .sections
            .into_iter()
            .map(|section| UgcSeasonSection {
                id: section.id,
                title: section.title,
                episodes: section
                    .episodes
                    .into_iter()
                    .map(|episode| UgcSeasonEpisode {
                        id: episode.id,
                        bvid: episode.bvid,
                        aid: episode.aid,
                        title: episode.title,
                        uploader: PlaylistUploader {
                            mid: episode.arc.author.mid,
                            name: episode.arc.author.name,
                            avatar_url: https_media_url(episode.arc.author.face),
                        },
                        cover_url: https_media_url(episode.arc.pic),
                        description: episode.arc.desc,
                        published_at: episode.arc.pubdate,
                        pages: episode.pages.into_iter().map(VideoPage::from).collect(),
                    })
                    .collect(),
            })
            .collect(),
    });
    Ok(VideoContextResult {
        video,
        pages,
        season,
    })
}

fn parse_favorite_folders(body: &str, owner_mid: u64) -> Result<FavoriteFolderList, BilibiliError> {
    let capability = "favorite_folders";
    let envelope: ApiEnvelope<RawFavoriteFoldersData> = parse_json(body, capability)?;
    let data = require_favorite_data(envelope, capability)?;
    let raw_items = match data.list {
        Some(items) => items,
        None if data.count == 0 => Vec::new(),
        None => {
            return Err(BilibiliError::contract(
                capability,
                "favorite folder count was non-zero but list was absent",
            ));
        }
    };
    if raw_items.iter().any(|item| item.mid != owner_mid) {
        return Err(BilibiliError::contract(
            capability,
            "favorite folder response contained a different owner mid",
        ));
    }
    Ok(FavoriteFolderList {
        source: "bilibili_favorites_readonly",
        owner_mid,
        total_count: data.count,
        items: raw_items
            .into_iter()
            .map(|item| FavoriteFolder {
                media_id: item.id,
                fid: item.fid,
                owner_mid: item.mid,
                title: item.title,
                media_count: item.media_count,
            })
            .collect(),
    })
}

fn parse_favorite_items(
    body: &str,
    requested_media_id: u64,
    page: u32,
) -> Result<FavoriteItemsPage, BilibiliError> {
    let capability = "favorite_items";
    let envelope: ApiEnvelope<RawFavoriteItemsData> = parse_json(body, capability)?;
    let data = require_favorite_data(envelope, capability)?;
    if data.info.id != requested_media_id {
        return Err(BilibiliError::contract(
            capability,
            "favorite response media id did not match the request",
        ));
    }
    let total_items = data.info.media_count;
    Ok(FavoriteItemsPage {
        source: "bilibili_favorites_readonly",
        folder: FavoriteFolderDetails {
            media_id: data.info.id,
            owner_mid: data.info.mid,
            title: data.info.title,
            cover_url: data.info.cover,
            description: data.info.intro,
        },
        page,
        page_size: FAVORITE_PAGE_SIZE,
        total_items,
        has_more: data.has_more,
        items: data
            .medias
            .into_iter()
            .map(favorite_resource_item)
            .collect(),
    })
}

fn favorite_resource_item(value: RawFavoriteResource) -> FavoriteResourceItem {
    let resource_kind = match value.resource_type {
        2 => FavoriteResourceKind::Video,
        12 => FavoriteResourceKind::Audio,
        21 => FavoriteResourceKind::VideoCollection,
        _ => FavoriteResourceKind::Unknown,
    };
    let bvid = nonempty_string(if value.bvid.is_empty() {
        value.bv_id
    } else {
        value.bvid
    });
    let known_page_count =
        (resource_kind == FavoriteResourceKind::Video && value.page > 0).then_some(value.page);
    let first_cid = value.ugc.map(|ugc| ugc.first_cid).filter(|cid| *cid > 0);
    FavoriteResourceItem {
        resource_id: value.id,
        resource_type_code: value.resource_type,
        resource_kind,
        bvid,
        title: value.title,
        cover_url: value.cover,
        description: value.intro,
        duration_seconds: value.duration,
        uploader: value.upper.map(|upper| PlaylistUploader {
            mid: upper.mid,
            name: upper.name,
            avatar_url: upper.face,
        }),
        published_at: value.pubtime,
        added_at: value.fav_time,
        availability: favorite_availability(value.attr),
        remote_attribute: value.attr,
        parts: VideoPartsHint {
            known_page_count,
            first_cid,
        },
    }
}

fn parse_collection_catalog(
    body: &str,
    requested_uploader_mid: u64,
) -> Result<CollectionCatalogPage, BilibiliError> {
    let capability = "collection_catalog";
    let envelope: ApiEnvelope<RawCollectionCatalogData> = parse_json(body, capability)?;
    let data = require_collection_data(envelope, capability)?;
    if data
        .items_lists
        .seasons_list
        .iter()
        .any(|group| group.meta.mid != requested_uploader_mid)
    {
        return Err(BilibiliError::contract(
            capability,
            "collection catalog contained a different uploader mid",
        ));
    }
    Ok(CollectionCatalogPage {
        source: "bilibili_collections_readonly",
        uploader_mid: requested_uploader_mid,
        page: data.items_lists.page.page_num,
        page_size: data.items_lists.page.page_size,
        reported_total: data.items_lists.page.total,
        items: data
            .items_lists
            .seasons_list
            .into_iter()
            .map(|group| collection_summary(group.meta))
            .collect(),
    })
}

fn parse_collection_items(
    body: &str,
    requested_uploader_mid: u64,
    requested_season_id: u64,
) -> Result<CollectionItemsPage, BilibiliError> {
    let capability = "collection_items";
    let envelope: ApiEnvelope<RawCollectionItemsData> = parse_json(body, capability)?;
    let data = require_collection_data(envelope, capability)?;
    if data.meta.mid != requested_uploader_mid || data.meta.season_id != requested_season_id {
        return Err(BilibiliError::contract(
            capability,
            "collection response identity did not match the request",
        ));
    }
    let total_items = data.page.total;
    Ok(CollectionItemsPage {
        source: "bilibili_collections_readonly",
        collection: collection_summary(data.meta),
        page: data.page.page_num,
        page_size: data.page.page_size,
        total_items,
        items: data
            .archives
            .into_iter()
            .map(collection_archive_item)
            .collect(),
    })
}

fn collection_summary(value: RawCollectionMeta) -> CollectionSummary {
    CollectionSummary {
        season_id: value.season_id,
        uploader_mid: value.mid,
        title: value.name,
        description: value.description,
        cover_url: value.cover,
        published_at: value.ptime,
        total_items: value.total,
    }
}

fn collection_archive_item(value: RawCollectionArchive) -> CollectionArchiveItem {
    CollectionArchiveItem {
        aid: value.aid,
        bvid: nonempty_string(value.bvid),
        title: value.title,
        cover_url: value.pic,
        duration_seconds: value.duration,
        published_at: value.pubdate,
        availability: collection_availability(value.state),
        remote_state: value.state,
        parts: VideoPartsHint {
            known_page_count: None,
            first_cid: None,
        },
    }
}

fn favorite_availability(attribute: i64) -> RemoteItemAvailability {
    match attribute {
        0 => RemoteItemAvailability::Available,
        1 | 9 => RemoteItemAvailability::Unavailable,
        _ => RemoteItemAvailability::Unknown,
    }
}

fn collection_availability(state: i64) -> RemoteItemAvailability {
    match state {
        0 => RemoteItemAvailability::Available,
        _ => RemoteItemAvailability::Unknown,
    }
}

fn nonempty_string(value: String) -> Option<String> {
    (!value.trim().is_empty()).then_some(value)
}

fn require_favorite_data<T>(
    envelope: ApiEnvelope<T>,
    capability: &'static str,
) -> Result<T, BilibiliError> {
    require_read_success(&envelope, capability)?;
    envelope
        .data
        .ok_or_else(|| BilibiliError::authentication_required(capability))
}

fn require_collection_data<T>(
    envelope: ApiEnvelope<T>,
    capability: &'static str,
) -> Result<T, BilibiliError> {
    require_read_success(&envelope, capability)?;
    envelope
        .data
        .ok_or_else(|| BilibiliError::CapabilityUnavailable {
            capability,
            reason: "Bilibili returned no collection data for a successful response".to_owned(),
        })
}

fn require_read_success<T>(
    envelope: &ApiEnvelope<T>,
    capability: &'static str,
) -> Result<(), BilibiliError> {
    match envelope.code {
        0 => Ok(()),
        -101 => Err(BilibiliError::remote_authentication_required(capability)),
        -352 => Err(BilibiliError::VerificationRequired {
            capability,
            evidence: VerificationEvidence::RemoteCodeMinus352,
        }),
        -403 => Err(BilibiliError::CapabilityUnavailable {
            capability,
            reason: format!(
                "Bilibili denied read access to this resource: {}",
                envelope.message
            ),
        }),
        code => Err(BilibiliError::Remote {
            capability,
            code,
            message: envelope.message.clone(),
        }),
    }
}

fn parse_related_videos(
    body: &str,
    seed_bvid: &str,
) -> Result<RelatedVideoCandidates, BilibiliError> {
    let capability = "related_videos";
    let envelope: ApiEnvelope<Vec<RawRelatedVideo>> = parse_json(body, capability)?;
    require_read_success(&envelope, capability)?;
    let raw_items = envelope
        .data
        .ok_or_else(|| BilibiliError::contract(capability, "successful response omitted data"))?;
    let mut items = Vec::with_capacity(raw_items.len());
    for raw in raw_items {
        if raw.aid == 0 || raw.owner.mid == 0 || raw.bvid.trim().is_empty() {
            return Err(BilibiliError::contract(
                capability,
                "candidate omitted a valid aid, bvid, or uploader mid",
            ));
        }
        items.push(RecommendationCandidate {
            retrieval_source: "bilibili_related_video",
            seed_bvid: seed_bvid.to_owned(),
            bvid: raw.bvid,
            aid: raw.aid,
            title: raw.title,
            uploader_mid: raw.owner.mid,
            uploader_name: raw.owner.name,
            duration_seconds: raw.duration,
            cover_url: raw.pic,
            description: raw.desc,
            published_at: raw.pubdate,
            availability: if raw.state == 0 {
                RemoteItemAvailability::Available
            } else {
                RemoteItemAvailability::Unknown
            },
        });
    }
    Ok(RelatedVideoCandidates {
        retrieval_source: "bilibili_related_video",
        seed_bvid: seed_bvid.to_owned(),
        items,
    })
}

fn parse_write_acknowledgement(body: &str, capability: &'static str) -> Result<(), BilibiliError> {
    let envelope: ApiEnvelope<serde_json::Value> = parse_json(body, capability)?;
    require_write_success(&envelope, capability)
}

fn parse_write_data<T: DeserializeOwned>(
    body: &str,
    capability: &'static str,
) -> Result<T, BilibiliError> {
    let envelope: ApiEnvelope<T> = parse_json(body, capability)?;
    require_write_success(&envelope, capability)?;
    envelope.data.ok_or_else(|| {
        BilibiliError::contract(capability, "successful write response omitted data")
    })
}

fn require_write_success<T>(
    envelope: &ApiEnvelope<T>,
    capability: &'static str,
) -> Result<(), BilibiliError> {
    match envelope.code {
        0 => Ok(()),
        -101 => Err(BilibiliError::remote_authentication_required(capability)),
        -111 => Err(BilibiliError::csrf(capability, CsrfFailureReason::Rejected)),
        code => Err(BilibiliError::Remote {
            capability,
            code,
            message: envelope.message.clone(),
        }),
    }
}

fn require_search_results<T>(
    result: Option<Vec<T>>,
    voucher: Option<String>,
    reported_result_count: u64,
    capability: &'static str,
) -> Result<Vec<T>, BilibiliError> {
    if voucher.is_some() {
        return Err(BilibiliError::VerificationRequired {
            capability,
            evidence: VerificationEvidence::VerificationVoucher,
        });
    }
    if reported_result_count == 0 && result.is_none() {
        return Ok(Vec::new());
    }
    result.ok_or_else(|| {
        BilibiliError::contract(
            capability,
            "search response contained neither results nor a verification voucher",
        )
    })
}

fn parse_audio_playback(
    body: &str,
    bvid: &str,
    cid: u64,
) -> Result<AudioPlaybackInfo, BilibiliError> {
    let envelope: ApiEnvelope<RawPlaybackData> = parse_json(body, "audio_playback")?;
    let data = require_data(envelope, "audio_playback")?;
    let audio: Vec<RawAudioStream> = data
        .dash
        .map(|dash| {
            let mut audio = dash.audio.unwrap_or_default();
            if let Some(flac) = dash.flac.and_then(|flac| flac.audio) {
                if !audio.iter().any(|stream| stream.id == flac.id) {
                    audio.push(flac);
                }
            }
            audio
        })
        .ok_or_else(|| BilibiliError::CapabilityUnavailable {
            capability: "audio_playback",
            reason: "response did not include DASH audio; login, entitlement, or another playback contract may be required"
                .to_owned(),
        })?;
    if audio.is_empty() {
        return Err(BilibiliError::CapabilityUnavailable {
            capability: "audio_playback",
            reason: "response included an empty DASH audio list".to_owned(),
        });
    }
    let streams: Vec<_> = audio.into_iter().map(Into::into).collect();
    if streams
        .iter()
        .any(|stream: &super::dto::AudioStream| stream.base_url.is_empty())
    {
        return Err(BilibiliError::contract(
            "audio_playback",
            "DASH audio stream omitted both baseUrl and base_url",
        ));
    }
    Ok(AudioPlaybackInfo {
        bvid: bvid.to_owned(),
        cid,
        quality: data.quality,
        format: data.format,
        duration_millis: data.timelength,
        streams,
    })
}

#[cfg(test)]
mod tests {
    use std::{
        io::{Read, Write},
        net::TcpListener,
        thread,
    };

    use super::*;

    #[derive(Clone)]
    struct FakeCredentialVault {
        state: Arc<Mutex<FakeCredentialVaultState>>,
    }

    #[derive(Default)]
    struct FakeCredentialVaultState {
        stored: Option<Vec<u8>>,
        delete_failure: Option<CredentialFailureKind>,
    }

    impl FakeCredentialVault {
        fn new() -> Self {
            Self {
                state: Arc::new(Mutex::new(FakeCredentialVaultState::default())),
            }
        }

        fn fail_delete_with(&self, failure: CredentialFailureKind) {
            self.state.lock().unwrap().delete_failure = Some(failure);
        }

        fn has_stored_secret(&self) -> bool {
            self.state.lock().unwrap().stored.is_some()
        }
    }

    impl CredentialVault for FakeCredentialVault {
        fn save(&self, secret: &[u8]) -> Result<(), CredentialVaultError> {
            self.state.lock().unwrap().stored = Some(secret.to_vec());
            Ok(())
        }

        fn load(&self) -> Result<Option<SecretBytes>, CredentialVaultError> {
            Ok(self
                .state
                .lock()
                .unwrap()
                .stored
                .clone()
                .map(SecretBytes::new))
        }

        fn delete(&self) -> Result<(), CredentialVaultError> {
            let mut state = self.state.lock().unwrap();
            if let Some(failure) = state.delete_failure {
                return Err(CredentialVaultError::new(failure));
            }
            state.stored = None;
            Ok(())
        }
    }

    fn synthetic_session(marker: &str) -> BilibiliSession {
        BilibiliSession {
            cookie_header: format!("SESSDATA={marker}; DedeUserID=42; bili_jct=synthetic-csrf"),
            refresh_token: Some(format!("refresh-{marker}")),
        }
    }

    fn serve_one_http_response(response: Vec<u8>, delay: Duration) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut request = Vec::new();
            let mut buffer = [0_u8; 1024];
            while !request.windows(4).any(|bytes| bytes == b"\r\n\r\n") {
                let read = stream.read(&mut buffer).unwrap();
                if read == 0 {
                    return;
                }
                request.extend_from_slice(&buffer[..read]);
            }
            if !delay.is_zero() {
                thread::sleep(delay);
            }
            let _ = stream.write_all(&response);
        });
        format!("http://{address}")
    }

    fn test_http_response(headers: &str, body: &[u8]) -> Vec<u8> {
        let mut response =
            format!("HTTP/1.1 200 OK\r\n{headers}Connection: close\r\n\r\n").into_bytes();
        response.extend_from_slice(body);
        response
    }

    #[test]
    fn http_resource_rejects_declared_response_length_before_reading_body() {
        tauri::async_runtime::block_on(async {
            let url = serve_one_http_response(
                test_http_response("Content-Length: 17\r\n", b""),
                Duration::ZERO,
            );
            let response = reqwest::Client::new().get(url).send().await.unwrap();
            let error = read_bounded_response_text(response, "bounded_fixture", 16)
                .await
                .unwrap_err();

            assert!(matches!(
                error,
                BilibiliError::CapabilityUnavailable {
                    capability: "bounded_fixture",
                    ..
                }
            ));
        });
    }

    #[test]
    fn http_resource_rejects_chunked_response_after_cumulative_limit() {
        tauri::async_runtime::block_on(async {
            let response = b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n10\r\n0123456789abcdef\r\n1\r\nZ\r\n0\r\n\r\n".to_vec();
            let url = serve_one_http_response(response, Duration::ZERO);
            let response = reqwest::Client::new().get(url).send().await.unwrap();
            let error = read_bounded_response_text(response, "bounded_fixture", 16)
                .await
                .unwrap_err();

            let serialized = serde_json::to_string(&error).unwrap();
            assert!(matches!(
                error,
                BilibiliError::CapabilityUnavailable {
                    capability: "bounded_fixture",
                    ..
                }
            ));
            assert!(!serialized.contains("0123456789abcdef"));
        });
    }

    #[test]
    fn http_resource_accepts_response_exactly_at_limit() {
        tauri::async_runtime::block_on(async {
            let url = serve_one_http_response(
                test_http_response("Content-Length: 16\r\n", b"0123456789abcdef"),
                Duration::ZERO,
            );
            let response = reqwest::Client::new().get(url).send().await.unwrap();
            let body = read_bounded_response_text(response, "bounded_fixture", 16)
                .await
                .unwrap();

            assert_eq!(body, "0123456789abcdef");
        });
    }

    #[test]
    fn http_resource_rejects_non_utf8_body_without_echoing_bytes() {
        tauri::async_runtime::block_on(async {
            let url = serve_one_http_response(
                test_http_response("Content-Length: 2\r\n", &[0xff, 0xfe]),
                Duration::ZERO,
            );
            let response = reqwest::Client::new().get(url).send().await.unwrap();
            let error = read_bounded_response_text(response, "utf8_fixture", 16)
                .await
                .unwrap_err();

            assert_eq!(
                serde_json::to_value(&error).unwrap(),
                serde_json::json!({
                    "kind": "contract_changed",
                    "capability": "utf8_fixture",
                    "message": "Bilibili response body was not valid UTF-8"
                })
            );
        });
    }

    #[test]
    fn http_resource_request_timeout_maps_to_safe_network_error() {
        tauri::async_runtime::block_on(async {
            let url = serve_one_http_response(
                test_http_response("Content-Length: 6\r\n", b"secret"),
                Duration::from_millis(200),
            );
            let mut state =
                BilibiliState::with_credential_vault(Box::new(FakeCredentialVault::new()));
            state.client = reqwest::Client::builder()
                .connect_timeout(Duration::from_millis(20))
                .timeout(Duration::from_millis(20))
                .redirect(reqwest::redirect::Policy::none())
                .build()
                .unwrap();
            let error = state
                .send_text(state.public_get(&url), "timeout_fixture")
                .await
                .unwrap_err();

            assert_eq!(
                serde_json::to_value(&error).unwrap(),
                serde_json::json!({
                    "kind": "network",
                    "capability": "timeout_fixture",
                    "message": "Bilibili request failed"
                })
            );
        });
    }

    #[test]
    fn http_resource_configured_client_does_not_follow_api_redirects() {
        tauri::async_runtime::block_on(async {
            let response = b"HTTP/1.1 302 Found\r\nLocation: https://example.invalid/secret\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".to_vec();
            let url = serve_one_http_response(response, Duration::ZERO);
            let state = BilibiliState::with_credential_vault(Box::new(FakeCredentialVault::new()));
            let error = state
                .send_text(state.public_get(&url), "redirect_fixture")
                .await
                .unwrap_err();

            assert!(matches!(
                error,
                BilibiliError::HttpStatus {
                    capability: "redirect_fixture",
                    status: 302
                }
            ));
        });
    }

    #[test]
    fn http_resource_current_api_fixtures_fit_defensive_body_budget() {
        let fixtures: &[(&str, &[u8])] = &[
            ("qr_generate", include_bytes!("fixtures/qr_generate.json")),
            (
                "qr_poll_waiting",
                include_bytes!("fixtures/qr_poll_waiting.json"),
            ),
            (
                "qr_poll_authenticated",
                include_bytes!("fixtures/qr_poll_authenticated.json"),
            ),
            ("video_search", include_bytes!("fixtures/video_search.json")),
            (
                "uploader_search",
                include_bytes!("fixtures/uploader_search.json"),
            ),
            (
                "search_voucher",
                include_bytes!("fixtures/search_voucher.json"),
            ),
            ("video_pages", include_bytes!("fixtures/video_pages.json")),
            ("video_owner", include_bytes!("fixtures/video_owner.json")),
            (
                "audio_playback",
                include_bytes!("fixtures/audio_playback.json"),
            ),
            (
                "interaction_success",
                include_bytes!("fixtures/interaction_success.json"),
            ),
            ("coin_success", include_bytes!("fixtures/coin_success.json")),
            (
                "related_videos",
                include_bytes!("fixtures/related_videos.json"),
            ),
            (
                "favorite_folders",
                include_bytes!("fixtures/favorite_folders.json"),
            ),
            (
                "favorite_items",
                include_bytes!("fixtures/favorite_items.json"),
            ),
            (
                "collection_catalog",
                include_bytes!("fixtures/collection_catalog.json"),
            ),
            (
                "collection_items",
                include_bytes!("fixtures/collection_items.json"),
            ),
        ];

        for (name, body) in fixtures {
            assert!(
                body.len() <= BILIBILI_MAX_RESPONSE_BODY_BYTES,
                "{name} fixture exceeds the defensive response budget"
            );
        }
    }

    #[test]
    fn parses_qr_ticket_contract() {
        let ticket = parse_qr_ticket(include_str!("fixtures/qr_generate.json")).unwrap();
        assert_eq!(ticket.qrcode_key, "fixture-key");
        assert!(ticket.url.contains("fixture-key"));
    }

    #[test]
    fn parses_waiting_qr_status_without_credentials() {
        let result = parse_qr_poll(include_str!("fixtures/qr_poll_waiting.json")).unwrap();
        assert_eq!(result.status, QrLoginStatus::WaitingForScan);
        assert!(!result.authenticated);
    }

    #[test]
    fn extracts_successful_qr_credentials_without_unrelated_query_values() {
        let envelope: ApiEnvelope<QrPollData> = parse_json(
            include_str!("fixtures/qr_poll_authenticated.json"),
            "qr_login_poll",
        )
        .unwrap();
        let data = require_data(envelope, "qr_login_poll").unwrap();
        let session = session_from_poll_response(
            &data.url,
            &data.refresh_token,
            &SessionCookieValues::default(),
        )
        .unwrap();
        assert!(session.cookie_header.contains("SESSDATA=fixture-session"));
        assert!(!session.cookie_header.contains("gourl"));
    }

    #[test]
    fn qr_poll_uses_session_cookies_from_response_headers_when_callback_omits_them() {
        tauri::async_runtime::block_on(async {
            let body = br#"{"code":0,"message":"0","data":{"url":"https://passport.biligame.com/crossDomain?gourl=https%3A%2F%2Fwww.bilibili.com%2F","refresh_token":"fixture-refresh","code":0,"message":""}}"#;
            let headers = format!(
                "Content-Length: {}\r\nSet-Cookie: SESSDATA=header-session; Path=/; HttpOnly; Secure\r\nSet-Cookie: bili_jct=header-csrf; Path=/; Secure\r\nSet-Cookie: DedeUserID=42; Path=/\r\n",
                body.len()
            );
            let url = serve_one_http_response(test_http_response(&headers, body), Duration::ZERO);
            let state = BilibiliState::with_credential_vault(Box::new(FakeCredentialVault::new()));
            let response = state.send_qr_poll(state.public_get(&url)).await.unwrap();
            let envelope: ApiEnvelope<QrPollData> =
                parse_json(&response.body, "qr_login_poll").unwrap();
            let data = require_data(envelope, "qr_login_poll").unwrap();
            let session = session_from_poll_response(
                &data.url,
                &data.refresh_token,
                &response.session_cookies,
            )
            .unwrap();

            assert_eq!(
                session.cookie_header,
                "SESSDATA=header-session; bili_jct=header-csrf; DedeUserID=42"
            );
            assert_eq!(session.refresh_token.as_deref(), Some("fixture-refresh"));
        });
    }

    #[test]
    fn qr_poll_rejects_conflicting_callback_and_header_cookies_without_echoing_secrets() {
        let mut headers = HeaderMap::new();
        headers.append(
            header::SET_COOKIE,
            "SESSDATA=header-secret; Path=/; HttpOnly".parse().unwrap(),
        );
        let response_cookies = session_cookie_values_from_headers(&headers).unwrap();
        let error = match session_from_poll_response(
            "https://passport.biligame.com/crossDomain?SESSDATA=callback-secret",
            "",
            &response_cookies,
        ) {
            Ok(_) => panic!("conflicting session cookies were accepted"),
            Err(error) => error,
        };
        let serialized = serde_json::to_string(&error).unwrap();

        assert!(matches!(error, BilibiliError::ContractChanged { .. }));
        assert!(!serialized.contains("header-secret"));
        assert!(!serialized.contains("callback-secret"));
    }

    #[test]
    fn stored_session_round_trip_uses_versioned_secret_bytes() {
        let session = BilibiliSession {
            cookie_header: "SESSDATA=synthetic-session".to_owned(),
            refresh_token: Some("synthetic-refresh".to_owned()),
        };
        let secret = encode_stored_session(&session).unwrap();
        let restored = decode_stored_session(secret).unwrap();
        assert_eq!(restored.cookie_header, "SESSDATA=synthetic-session");
        assert_eq!(restored.refresh_token.as_deref(), Some("synthetic-refresh"));
    }

    #[test]
    fn unsupported_stored_session_version_requires_relogin() {
        let secret = SecretBytes::new(
            br#"{"schemaVersion":2,"cookieHeader":"SESSDATA=synthetic","refreshToken":null}"#
                .to_vec(),
        );
        let error = match decode_stored_session(secret) {
            Ok(_) => panic!("unsupported credential version was accepted"),
            Err(error) => error,
        };
        assert_eq!(error.kind(), CredentialFailureKind::UnsupportedVersion);
    }

    #[test]
    fn known_remote_not_logged_in_code_is_distinct_from_local_missing_session() {
        let remote = require_data::<serde_json::Value>(
            ApiEnvelope {
                code: -101,
                message: "not logged in".to_owned(),
                data: None,
            },
            "fixture_remote_call",
        )
        .unwrap_err();
        let local = BilibiliError::authentication_required("fixture_local_call");

        assert!(remote.is_remote_authentication_required());
        assert!(!local.is_remote_authentication_required());
        assert!(matches!(
            &remote,
            BilibiliError::AuthenticationRequired {
                capability: "fixture_remote_call",
                ..
            }
        ));
        assert_eq!(
            serde_json::to_value(&remote).unwrap(),
            serde_json::json!({
                "kind": "authentication_required",
                "capability": "fixture_remote_call",
                "message": "A valid Bilibili login session is required"
            })
        );
    }

    #[test]
    fn non_authentication_failures_never_request_session_invalidation() {
        let errors = [
            BilibiliError::network("fixture"),
            BilibiliError::HttpStatus {
                capability: "fixture",
                status: 503,
            },
            BilibiliError::CapabilityUnavailable {
                capability: "fixture",
                reason: "risk verification required".to_owned(),
            },
            BilibiliError::contract("fixture", "unexpected response"),
        ];

        assert!(errors
            .iter()
            .all(|error| !error.is_remote_authentication_required()));
    }

    #[test]
    fn remote_authentication_failure_deletes_secret_and_requires_relogin() {
        tauri::async_runtime::block_on(async {
            let vault = FakeCredentialVault::new();
            let state = BilibiliState::with_credential_vault(Box::new(vault.clone()));
            state
                .persist_authenticated_session(synthetic_session("expired"))
                .await
                .unwrap();
            let context = state.authenticated_request_context().unwrap();

            assert!(state.invalidate_expired_session(context).await.unwrap());
            assert!(!vault.has_stored_secret());
            assert_eq!(
                state.auth_status().unwrap(),
                AuthStatus {
                    authenticated: false,
                    state: AuthState::NeedsRelogin,
                }
            );
        });
    }

    #[test]
    fn vault_delete_failure_keeps_memory_signed_out_and_returns_typed_error() {
        tauri::async_runtime::block_on(async {
            let vault = FakeCredentialVault::new();
            let state = BilibiliState::with_credential_vault(Box::new(vault.clone()));
            state
                .persist_authenticated_session(synthetic_session("expired"))
                .await
                .unwrap();
            let context = state.authenticated_request_context().unwrap();
            vault.fail_delete_with(CredentialFailureKind::AccessDenied);

            let error = state.invalidate_expired_session(context).await.unwrap_err();

            assert!(matches!(
                error,
                BilibiliError::CredentialStorage {
                    operation: "delete_invalid_session",
                    reason: CredentialFailureKind::AccessDenied,
                }
            ));
            assert_eq!(
                state.auth_status().unwrap(),
                AuthStatus {
                    authenticated: false,
                    state: AuthState::NeedsRelogin,
                }
            );
            assert!(vault.has_stored_secret());
        });
    }

    #[test]
    fn stale_remote_failure_does_not_clear_a_newer_login() {
        tauri::async_runtime::block_on(async {
            let vault = FakeCredentialVault::new();
            let state = BilibiliState::with_credential_vault(Box::new(vault.clone()));
            state
                .persist_authenticated_session(synthetic_session("old"))
                .await
                .unwrap();
            let stale_context = state.authenticated_request_context().unwrap();
            state
                .persist_authenticated_session(synthetic_session("new"))
                .await
                .unwrap();

            assert!(!state
                .invalidate_expired_session(stale_context)
                .await
                .unwrap());
            assert_eq!(
                state.auth_status().unwrap(),
                AuthStatus {
                    authenticated: true,
                    state: AuthState::Authenticated,
                }
            );
            assert!(vault.has_stored_secret());
        });
    }

    #[test]
    fn parses_video_search_contract() {
        let page = parse_video_search(include_str!("fixtures/video_search.json")).unwrap();
        assert_eq!(page.items.len(), 1);
        assert_eq!(page.items[0].bvid, "BV1fixture01");
        assert_eq!(page.items[0].title, "Fixture Song");
        assert_eq!(page.source, "bilibili_web_search");
    }

    #[test]
    fn parses_music_ranking_with_https_covers_and_duration_text() {
        let ranking = parse_music_ranking(include_str!("fixtures/music_ranking.json")).unwrap();
        assert_eq!(ranking.items.len(), 2);
        assert_eq!(ranking.items[0].uploader_name, "热门音乐 UP 一");
        assert_eq!(ranking.items[0].duration_text, "04:05");
        assert_eq!(ranking.items[1].duration_text, "1:01:01");
        assert!(ranking
            .items
            .iter()
            .all(|item| item.cover_url.starts_with("https://")));
    }

    #[test]
    fn parses_uploader_search_contract() {
        let page = parse_uploader_search(include_str!("fixtures/uploader_search.json")).unwrap();
        assert_eq!(page.items.len(), 1);
        assert_eq!(page.items[0].mid, 42);
        assert_eq!(page.items[0].name, "Fixture Uploader");
    }

    #[test]
    fn uploader_search_accepts_an_omitted_result_when_reported_count_is_zero() {
        let page =
            parse_uploader_search(include_str!("fixtures/uploader_search_empty.json")).unwrap();
        assert!(page.items.is_empty());
        assert_eq!(page.total_results, 0);
        assert_eq!(page.total_pages, 0);
    }

    #[test]
    fn verification_voucher_is_not_reported_as_empty_search() {
        let error = parse_video_search(include_str!("fixtures/search_voucher.json")).unwrap_err();
        assert!(matches!(
            error,
            BilibiliError::VerificationRequired {
                capability: "video_search",
                ..
            }
        ));
    }

    #[test]
    fn parses_video_pages_contract() {
        let envelope: ApiEnvelope<Vec<RawVideoPage>> =
            parse_json(include_str!("fixtures/video_pages.json"), "video_pages").unwrap();
        let pages = require_data(envelope, "video_pages").unwrap();
        assert_eq!(pages[0].cid, 62131);
        assert_eq!(pages[0].duration, 2055);
    }

    #[test]
    fn parses_video_owner_with_exact_requested_identity() {
        let owner = parse_video_owner(include_str!("fixtures/video_owner.json"), "BV1fixtureOwner")
            .unwrap();

        assert_eq!(owner.bvid, "BV1fixtureOwner");
        assert_eq!(owner.owner.mid, 42);
        assert_eq!(owner.owner.name, "Fixture uploader");
    }

    #[test]
    fn parses_video_context_with_single_page_and_ugc_season() {
        let context =
            parse_video_context(include_str!("fixtures/video_context.json"), "BV-context").unwrap();
        assert_eq!(context.video.bvid, "BV-context");
        assert_eq!(context.pages.len(), 1);
        let season = context.season.unwrap();
        assert_eq!(season.id, 301);
        assert_eq!(season.sections[0].episodes[0].bvid, "BV-episode");
        assert_eq!(season.sections[0].episodes[0].pages[0].cid, 202);
        assert!(season.cover_url.starts_with("https://"));
    }

    #[test]
    fn video_owner_bvid_must_match_request() {
        let error = parse_video_owner(include_str!("fixtures/video_owner.json"), "BV1different")
            .unwrap_err();

        assert!(matches!(
            error,
            BilibiliError::ContractChanged {
                capability: "video_owner",
                ..
            }
        ));
    }

    #[test]
    fn video_owner_requires_positive_mid_and_nonempty_name() {
        let invalid = include_str!("fixtures/video_owner.json")
            .replace("\"mid\": 42", "\"mid\": 0")
            .replace("\"name\": \"Fixture uploader\"", "\"name\": \"   \"");
        let error = parse_video_owner(&invalid, "BV1fixtureOwner").unwrap_err();

        assert!(matches!(
            error,
            BilibiliError::ContractChanged {
                capability: "video_owner",
                ..
            }
        ));
    }

    #[test]
    fn video_owner_preserves_nonzero_bilibili_error_as_typed_remote_failure() {
        let rejected = include_str!("fixtures/video_owner.json")
            .replace("\"code\": 0", "\"code\": -404")
            .replace("\"message\": \"OK\"", "\"message\": \"not found\"");
        let error = parse_video_owner(&rejected, "BV1fixtureOwner").unwrap_err();

        assert!(matches!(
            error,
            BilibiliError::Remote {
                capability: "video_owner",
                code: -404,
                ..
            }
        ));
    }

    #[test]
    fn parses_dash_audio_without_persisting_it() {
        let playback = parse_audio_playback(
            include_str!("fixtures/audio_playback.json"),
            "BV1fixture01",
            62131,
        )
        .unwrap();
        assert_eq!(playback.streams.len(), 2);
        assert_eq!(playback.streams[0].mime_type, "audio/mp4");
        assert_eq!(playback.streams[1].id, 30251);
    }

    #[test]
    fn parses_readonly_favorite_folders_contract() {
        let folders =
            parse_favorite_folders(include_str!("fixtures/favorite_folders.json"), 42).unwrap();

        assert_eq!(folders.source, "bilibili_favorites_readonly");
        assert_eq!(folders.owner_mid, 42);
        assert_eq!(folders.total_count, 2);
        assert_eq!(folders.items[0].media_id, 1001);
        assert_eq!(folders.items[0].media_count, 2);
    }

    #[test]
    fn favorite_folders_require_auth_when_success_response_omits_data() {
        let error =
            parse_favorite_folders(r#"{"code":0,"message":"OK","data":null}"#, 42).unwrap_err();

        assert!(matches!(
            error,
            BilibiliError::AuthenticationRequired {
                capability: "favorite_folders",
                ..
            }
        ));
    }

    #[test]
    fn favorite_folder_owner_identity_must_match_request() {
        let error =
            parse_favorite_folders(include_str!("fixtures/favorite_folders.json"), 43).unwrap_err();

        assert!(matches!(
            error,
            BilibiliError::ContractChanged {
                capability: "favorite_folders",
                ..
            }
        ));
    }

    #[test]
    fn extracts_current_user_mid_from_authenticated_cookie() {
        let mid = user_mid_from_cookie(
            "SESSDATA=synthetic; DedeUserID=42; bili_jct=synthetic",
            "favorite_folders",
        )
        .unwrap();

        assert_eq!(mid, 42);
    }

    #[test]
    fn favorite_folder_listing_reports_missing_user_mid_as_unavailable() {
        let error = user_mid_from_cookie("SESSDATA=synthetic", "favorite_folders").unwrap_err();

        assert!(matches!(
            error,
            BilibiliError::CapabilityUnavailable {
                capability: "favorite_folders",
                ..
            }
        ));
    }

    #[test]
    fn parses_favorite_items_without_dropping_resource_state() {
        let page =
            parse_favorite_items(include_str!("fixtures/favorite_items.json"), 1001, 1).unwrap();

        assert_eq!(page.page_size, FAVORITE_PAGE_SIZE);
        assert_eq!(page.total_items, 3);
        assert!(!page.has_more);
        assert_eq!(page.items[0].resource_kind, FavoriteResourceKind::Video);
        assert_eq!(page.items[0].parts.known_page_count, Some(2));
        assert_eq!(page.items[0].parts.first_cid, Some(7001));
        assert_eq!(
            page.items[1].availability,
            RemoteItemAvailability::Unavailable
        );
        assert_eq!(page.items[1].bvid, None);
        assert_eq!(page.items[2].resource_kind, FavoriteResourceKind::Audio);
        assert_eq!(page.items[2].bvid.as_deref(), Some("BV1fixture02"));
    }

    #[test]
    fn favorite_items_identity_must_match_request() {
        let error = parse_favorite_items(include_str!("fixtures/favorite_items.json"), 1002, 1)
            .unwrap_err();

        assert!(matches!(
            error,
            BilibiliError::ContractChanged {
                capability: "favorite_items",
                ..
            }
        ));
    }

    #[test]
    fn parses_only_seasons_from_collection_catalog() {
        let page =
            parse_collection_catalog(include_str!("fixtures/collection_catalog.json"), 42).unwrap();

        assert_eq!(page.source, "bilibili_collections_readonly");
        assert_eq!(page.page, 1);
        assert_eq!(page.page_size, COLLECTION_CATALOG_PAGE_SIZE);
        assert_eq!(page.reported_total, 2);
        assert_eq!(page.items.len(), 1);
        assert_eq!(page.items[0].season_id, 2001);
        assert_eq!(page.items[0].title, "Fixture collection");
    }

    #[test]
    fn parses_collection_items_and_preserves_unknown_remote_state() {
        let page = parse_collection_items(include_str!("fixtures/collection_items.json"), 42, 2001)
            .unwrap();

        assert_eq!(page.page_size, COLLECTION_ITEMS_PAGE_SIZE);
        assert_eq!(page.total_items, 2);
        assert_eq!(page.items[0].bvid.as_deref(), Some("BV1fixture03"));
        assert_eq!(page.items[0].parts.known_page_count, None);
        assert_eq!(page.items[0].parts.first_cid, None);
        assert_eq!(page.items[1].bvid, None);
        assert_eq!(page.items[1].remote_state, -1);
        assert_eq!(page.items[1].availability, RemoteItemAvailability::Unknown);
    }

    #[test]
    fn collection_identity_must_match_request() {
        let error =
            parse_collection_items(include_str!("fixtures/collection_items.json"), 42, 2002)
                .unwrap_err();

        assert!(matches!(
            error,
            BilibiliError::ContractChanged {
                capability: "collection_items",
                ..
            }
        ));
    }

    #[test]
    fn collection_risk_verification_is_a_typed_capability_error() {
        let error = parse_collection_catalog(
            r#"{"code":-352,"message":"risk verification required","data":null}"#,
            42,
        )
        .unwrap_err();

        assert!(matches!(
            error,
            BilibiliError::VerificationRequired {
                capability: "collection_catalog",
                ..
            }
        ));
    }

    #[test]
    fn zero_page_is_rejected_instead_of_silently_rewritten() {
        let error = required_page(0).unwrap_err();

        assert!(matches!(
            error,
            BilibiliError::InvalidInput { field: "page", .. }
        ));
    }

    #[test]
    fn parses_related_candidates_without_exposing_or_inventing_cid() {
        let candidates =
            parse_related_videos(include_str!("fixtures/related_videos.json"), "BV1seed0001")
                .unwrap();

        assert_eq!(candidates.retrieval_source, "bilibili_related_video");
        assert_eq!(candidates.seed_bvid, "BV1seed0001");
        assert_eq!(candidates.items.len(), 2);
        assert_eq!(candidates.items[0].bvid, "BV1related01");
        assert_eq!(candidates.items[0].uploader_mid, 42);
        assert_eq!(candidates.items[0].duration_seconds, 245);
        assert_eq!(
            candidates.items[0].availability,
            RemoteItemAvailability::Available
        );
        assert_eq!(
            candidates.items[1].availability,
            RemoteItemAvailability::Unknown
        );
        let serialized = serde_json::to_value(&candidates.items[0]).unwrap();
        assert!(serialized.get("cid").is_none());
    }

    #[test]
    fn related_remote_error_is_not_reported_as_an_empty_candidate_list() {
        let error = parse_related_videos(
            r#"{"code":-400,"message":"invalid seed","data":null}"#,
            "BV1invalid",
        )
        .unwrap_err();

        assert!(matches!(
            error,
            BilibiliError::Remote {
                capability: "related_videos",
                code: -400,
                ..
            }
        ));
    }

    #[test]
    fn related_success_without_data_is_a_contract_error() {
        let error = parse_related_videos(r#"{"code":0,"message":"OK","data":null}"#, "BV1seed0001")
            .unwrap_err();

        assert!(matches!(
            error,
            BilibiliError::ContractChanged {
                capability: "related_videos",
                ..
            }
        ));
    }

    #[test]
    fn related_auth_and_risk_failures_remain_typed() {
        let auth = parse_related_videos(
            r#"{"code":-101,"message":"not logged in","data":null}"#,
            "BV1seed0001",
        )
        .unwrap_err();
        let risk = parse_related_videos(
            r#"{"code":-352,"message":"risk verification","data":null}"#,
            "BV1seed0001",
        )
        .unwrap_err();

        assert!(matches!(
            auth,
            BilibiliError::AuthenticationRequired {
                capability: "related_videos",
                ..
            }
        ));
        assert!(matches!(
            risk,
            BilibiliError::VerificationRequired {
                capability: "related_videos",
                ..
            }
        ));
    }

    #[test]
    fn malformed_related_candidate_fails_the_whole_contract() {
        let error = parse_related_videos(
            r#"{"code":0,"message":"OK","data":[{"aid":0,"bvid":"","title":"invalid","owner":{"mid":0,"name":""},"duration":0,"pic":"","desc":"","pubdate":0,"state":0}]}"#,
            "BV1seed0001",
        )
        .unwrap_err();

        assert!(matches!(
            error,
            BilibiliError::ContractChanged {
                capability: "related_videos",
                ..
            }
        ));
    }

    #[test]
    fn video_like_form_matches_verified_web_contract() {
        let form = VideoLikeForm {
            bvid: "BV1fixture01",
            like: 2,
            csrf: "synthetic-csrf",
        };

        assert_eq!(
            serde_json::to_value(form).unwrap(),
            serde_json::json!({
                "bvid": "BV1fixture01",
                "like": 2,
                "csrf": "synthetic-csrf"
            })
        );
    }

    #[test]
    fn video_coin_form_preserves_count_and_optional_like_choice() {
        let form = VideoCoinForm {
            bvid: "BV1fixture01",
            multiply: 2,
            select_like: 0,
            csrf: "synthetic-csrf",
        };

        assert_eq!(
            serde_json::to_value(form).unwrap(),
            serde_json::json!({
                "bvid": "BV1fixture01",
                "multiply": 2,
                "select_like": 0,
                "csrf": "synthetic-csrf"
            })
        );
    }

    #[test]
    fn uploader_follow_form_omits_unconfirmed_source_code() {
        let form = UploaderFollowForm {
            fid: 42,
            act: 1,
            csrf: "synthetic-csrf",
        };

        assert_eq!(
            serde_json::to_value(form).unwrap(),
            serde_json::json!({
                "fid": 42,
                "act": 1,
                "csrf": "synthetic-csrf"
            })
        );
    }

    #[test]
    fn csrf_is_extracted_from_cookie_without_returning_the_cookie() {
        let csrf = csrf_from_cookie(
            "SESSDATA=synthetic-session; bili_jct=synthetic-csrf; DedeUserID=42",
            "video_like",
        )
        .unwrap();

        assert_eq!(csrf.as_str(), "synthetic-csrf");
    }

    #[test]
    fn missing_csrf_is_a_typed_error() {
        let error = csrf_from_cookie("SESSDATA=synthetic-session", "video_like").unwrap_err();

        assert!(matches!(
            error,
            BilibiliError::Csrf {
                capability: "video_like",
                reason: CsrfFailureReason::Missing,
                ..
            }
        ));
    }

    #[test]
    fn remote_csrf_rejection_is_not_a_generic_remote_error() {
        let error = parse_write_acknowledgement(
            r#"{"code":-111,"message":"csrf check failed","data":null}"#,
            "video_coin",
        )
        .unwrap_err();

        assert!(matches!(
            error,
            BilibiliError::Csrf {
                capability: "video_coin",
                reason: CsrfFailureReason::Rejected,
                ..
            }
        ));
    }

    #[test]
    fn parses_synthetic_write_acknowledgement_and_coin_result() {
        parse_write_acknowledgement(
            include_str!("fixtures/interaction_success.json"),
            "video_like",
        )
        .unwrap();
        let coin: RawCoinResult =
            parse_write_data(include_str!("fixtures/coin_success.json"), "video_coin").unwrap();

        assert!(coin.like);
    }

    #[test]
    fn coin_count_is_limited_to_the_verified_one_or_two_range() {
        assert_eq!(required_coin_multiply(1).unwrap(), 1);
        assert_eq!(required_coin_multiply(2).unwrap(), 2);
        assert!(matches!(
            required_coin_multiply(0).unwrap_err(),
            BilibiliError::InvalidInput {
                field: "multiply",
                ..
            }
        ));
    }

    #[test]
    fn parses_account_navigation_profile_and_wbi_keys() {
        let nav = parse_nav_data(
            r#"{"code":0,"message":"0","data":{"isLogin":true,"mid":42,"uname":"Fixture account","face":"https://i0.hdslb.com/face.jpg","wbi_img":{"img_url":"https://i0.hdslb.com/bfs/wbi/abcdefghijklmnopqrstuvwxyzABCDEF.png","sub_url":"https://i0.hdslb.com/bfs/wbi/GHIJKLMNOPQRSTUVWXYZ0123456789abcd.png"}}}"#,
            "account_profile",
        )
        .unwrap();

        assert!(nav.is_login);
        assert_eq!(nav.mid, 42);
        assert_eq!(nav.uname, "Fixture account");
        assert_eq!(wbi_mixin_key(&nav).unwrap().chars().count(), 32);
    }

    #[test]
    fn parses_uploader_video_page_without_rewriting_video_owner_identity() {
        let page = parse_uploader_videos(
            r#"{"code":0,"message":"0","data":{"list":{"vlist":[{"bvid":"BV1fixtureUpload","aid":301,"title":"Fixture upload","author":"Actual uploader","mid":7,"length":"03:00","pic":"https://i0.hdslb.com/upload.jpg","description":"Synthetic fixture","created":1700000200}]},"page":{"pn":2,"ps":30,"count":31}}}"#,
            42,
            2,
        )
        .unwrap();

        assert_eq!(page.uploader_mid, 42);
        assert_eq!(page.total_pages, 2);
        assert_eq!(page.items[0].uploader_mid, 7);
        assert_eq!(page.items[0].uploader_name, "Actual uploader");
    }
}
