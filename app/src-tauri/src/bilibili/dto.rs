use serde::{Deserialize, Serialize};
use zeroize::{Zeroize, ZeroizeOnDrop};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackendHealth {
    pub status: &'static str,
    pub backend: &'static str,
    pub version: &'static str,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QrLoginTicket {
    pub url: String,
    pub qrcode_key: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum QrLoginStatus {
    WaitingForScan,
    WaitingForConfirmation,
    Expired,
    Authenticated,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QrLoginPollResult {
    pub status: QrLoginStatus,
    pub message: String,
    pub authenticated: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum AuthState {
    Restoring,
    SignedOut,
    Authenticated,
    NeedsRelogin,
    CredentialUnavailable,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthStatus {
    pub authenticated: bool,
    pub state: AuthState,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BilibiliAccountProfile {
    pub mid: u64,
    pub name: String,
    pub avatar_url: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoLikeResult {
    pub bvid: String,
    pub liked: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoCoinResult {
    pub bvid: String,
    pub requested_multiply: u8,
    pub requested_like: bool,
    pub like_applied: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UploaderFollowResult {
    pub uploader_mid: u64,
    pub following: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RelatedVideoCandidates {
    pub retrieval_source: &'static str,
    pub seed_bvid: String,
    pub items: Vec<RecommendationCandidate>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecommendationCandidate {
    pub retrieval_source: &'static str,
    pub seed_bvid: String,
    pub bvid: String,
    pub aid: u64,
    pub title: String,
    pub uploader_mid: u64,
    pub uploader_name: String,
    pub duration_seconds: u64,
    pub cover_url: String,
    pub description: String,
    pub published_at: i64,
    pub availability: RemoteItemAvailability,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchPage<T> {
    pub source: &'static str,
    pub page: u32,
    pub page_size: u32,
    pub total_results: u64,
    pub total_pages: u32,
    pub items: Vec<T>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoSearchItem {
    pub bvid: String,
    pub aid: u64,
    pub title: String,
    pub uploader_name: String,
    pub uploader_mid: u64,
    pub duration_text: String,
    pub cover_url: String,
    pub description: String,
    pub published_at: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicRankingResult {
    pub items: Vec<VideoSearchItem>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawMusicRankingData {
    #[serde(default)]
    pub list: Vec<RawMusicRankingItem>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawMusicRankingItem {
    pub bvid: String,
    pub aid: u64,
    pub title: String,
    pub pic: String,
    pub duration: u64,
    #[serde(default)]
    pub desc: String,
    #[serde(default)]
    pub pubdate: i64,
    pub owner: RawMusicRankingOwner,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawMusicRankingOwner {
    pub mid: u64,
    pub name: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UploaderVideosPage {
    pub uploader_mid: u64,
    pub page: u32,
    pub page_size: u32,
    pub total_items: u64,
    pub total_pages: u32,
    pub items: Vec<VideoSearchItem>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawNavData {
    #[serde(rename = "isLogin")]
    pub is_login: bool,
    #[serde(default)]
    pub mid: u64,
    #[serde(default)]
    pub uname: String,
    #[serde(default)]
    pub face: String,
    pub wbi_img: RawWbiImages,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawWbiImages {
    pub img_url: String,
    pub sub_url: String,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawUploaderVideosData {
    pub list: RawUploaderVideoList,
    pub page: RawUploaderVideoPage,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawUploaderVideoList {
    #[serde(default)]
    pub vlist: Vec<RawUploaderVideoItem>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawUploaderVideoPage {
    pub pn: u32,
    pub ps: u32,
    pub count: u64,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawUploaderVideoItem {
    pub bvid: String,
    pub aid: u64,
    pub title: String,
    pub author: String,
    pub mid: u64,
    pub length: String,
    pub pic: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub created: i64,
}

impl From<RawUploaderVideoItem> for VideoSearchItem {
    fn from(value: RawUploaderVideoItem) -> Self {
        Self {
            bvid: value.bvid,
            aid: value.aid,
            title: value.title,
            uploader_name: value.author,
            uploader_mid: value.mid,
            duration_text: value.length,
            cover_url: value.pic,
            description: value.description,
            published_at: value.created,
        }
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UploaderSearchItem {
    pub mid: u64,
    pub name: String,
    pub signature: String,
    pub avatar_url: String,
    pub fans: u64,
    pub videos: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoPagesResult {
    pub bvid: String,
    pub pages: Vec<VideoPage>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoOwnerResult {
    pub bvid: String,
    pub owner: PlaylistUploader,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoContextResult {
    pub video: VideoSearchItem,
    pub pages: Vec<VideoPage>,
    pub season: Option<UgcSeason>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UgcSeason {
    pub id: u64,
    pub title: String,
    pub cover_url: String,
    pub description: String,
    pub owner_mid: u64,
    pub sections: Vec<UgcSeasonSection>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UgcSeasonSection {
    pub id: u64,
    pub title: String,
    pub episodes: Vec<UgcSeasonEpisode>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UgcSeasonEpisode {
    pub id: u64,
    pub bvid: String,
    pub aid: u64,
    pub title: String,
    pub uploader: PlaylistUploader,
    pub cover_url: String,
    pub description: String,
    pub published_at: i64,
    pub pages: Vec<VideoPage>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoPage {
    pub cid: u64,
    pub page: u32,
    pub part: String,
    pub duration_seconds: u64,
    pub dimension: VideoDimension,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoDimension {
    pub width: u32,
    pub height: u32,
    pub rotate: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioPlaybackInfo {
    pub bvid: String,
    pub cid: u64,
    pub quality: u32,
    pub format: String,
    pub duration_millis: u64,
    pub streams: Vec<AudioStream>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreparedAudioPlayback {
    pub session_id: String,
    pub playback: AudioPlaybackInfo,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioStream {
    pub id: u32,
    pub base_url: String,
    pub backup_urls: Vec<String>,
    pub bandwidth: u64,
    pub mime_type: String,
    pub codecs: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FavoriteFolderList {
    pub source: &'static str,
    pub owner_mid: u64,
    pub total_count: u64,
    pub items: Vec<FavoriteFolder>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FavoriteFolder {
    pub media_id: u64,
    pub fid: u64,
    pub owner_mid: u64,
    pub title: String,
    pub media_count: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FavoriteItemsPage {
    pub source: &'static str,
    pub folder: FavoriteFolderDetails,
    pub page: u32,
    pub page_size: u32,
    pub total_items: u64,
    pub has_more: bool,
    pub items: Vec<FavoriteResourceItem>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FavoriteFolderDetails {
    pub media_id: u64,
    pub owner_mid: u64,
    pub title: String,
    pub cover_url: String,
    pub description: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum FavoriteResourceKind {
    Video,
    Audio,
    VideoCollection,
    Unknown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum RemoteItemAvailability {
    Available,
    Unavailable,
    Unknown,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoPartsHint {
    pub known_page_count: Option<u32>,
    pub first_cid: Option<u64>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FavoriteResourceItem {
    pub resource_id: u64,
    pub resource_type_code: i64,
    pub resource_kind: FavoriteResourceKind,
    pub bvid: Option<String>,
    pub title: String,
    pub cover_url: String,
    pub description: String,
    pub duration_seconds: u64,
    pub uploader: Option<PlaylistUploader>,
    pub published_at: i64,
    pub added_at: i64,
    pub availability: RemoteItemAvailability,
    pub remote_attribute: i64,
    pub parts: VideoPartsHint,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistUploader {
    pub mid: u64,
    pub name: String,
    pub avatar_url: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectionCatalogPage {
    pub source: &'static str,
    pub uploader_mid: u64,
    pub page: u32,
    pub page_size: u32,
    pub reported_total: u64,
    pub items: Vec<CollectionSummary>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectionSummary {
    pub season_id: u64,
    pub uploader_mid: u64,
    pub title: String,
    pub description: String,
    pub cover_url: String,
    pub published_at: i64,
    pub total_items: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectionItemsPage {
    pub source: &'static str,
    pub collection: CollectionSummary,
    pub page: u32,
    pub page_size: u32,
    pub total_items: u64,
    pub items: Vec<CollectionArchiveItem>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectionArchiveItem {
    pub aid: u64,
    pub bvid: Option<String>,
    pub title: String,
    pub cover_url: String,
    pub duration_seconds: u64,
    pub published_at: i64,
    pub availability: RemoteItemAvailability,
    pub remote_state: i64,
    pub parts: VideoPartsHint,
}

#[derive(Debug, Deserialize)]
pub(crate) struct ApiEnvelope<T> {
    pub code: i64,
    #[serde(default)]
    pub message: String,
    pub data: Option<T>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawCoinResult {
    pub like: bool,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawRelatedVideo {
    pub aid: u64,
    pub bvid: String,
    pub title: String,
    pub owner: RawRelatedVideoOwner,
    pub duration: u64,
    pub pic: String,
    #[serde(default)]
    pub desc: String,
    pub pubdate: i64,
    pub state: i64,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawRelatedVideoOwner {
    pub mid: u64,
    pub name: String,
}

#[derive(Debug, Deserialize)]
pub(crate) struct QrGenerateData {
    pub url: String,
    pub qrcode_key: String,
}

#[derive(Deserialize, Zeroize, ZeroizeOnDrop)]
pub(crate) struct QrPollData {
    #[serde(default)]
    pub url: String,
    #[serde(default)]
    pub refresh_token: String,
    pub code: i64,
    #[serde(default)]
    pub message: String,
}

#[derive(Debug, Deserialize)]
pub(crate) struct SearchData<T> {
    #[serde(default)]
    pub page: u32,
    #[serde(default)]
    pub pagesize: u32,
    #[serde(default, rename = "numResults")]
    pub num_results: u64,
    #[serde(default, rename = "numPages")]
    pub num_pages: u32,
    pub result: Option<Vec<T>>,
    pub v_voucher: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawVideoSearchItem {
    pub bvid: String,
    pub aid: u64,
    pub title: String,
    pub author: String,
    pub mid: u64,
    pub duration: String,
    pub pic: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub pubdate: i64,
}

impl From<RawVideoSearchItem> for VideoSearchItem {
    fn from(value: RawVideoSearchItem) -> Self {
        Self {
            bvid: value.bvid,
            aid: value.aid,
            title: strip_search_keyword_highlight(value.title),
            uploader_name: value.author,
            uploader_mid: value.mid,
            duration_text: value.duration,
            cover_url: value.pic,
            description: value.description,
            published_at: value.pubdate,
        }
    }
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawUploaderSearchItem {
    pub mid: u64,
    pub uname: String,
    #[serde(default)]
    pub usign: String,
    #[serde(default)]
    pub upic: String,
    #[serde(default)]
    pub fans: u64,
    #[serde(default)]
    pub videos: u64,
}

impl From<RawUploaderSearchItem> for UploaderSearchItem {
    fn from(value: RawUploaderSearchItem) -> Self {
        Self {
            mid: value.mid,
            name: strip_search_keyword_highlight(value.uname),
            signature: value.usign,
            avatar_url: value.upic,
            fans: value.fans,
            videos: value.videos,
        }
    }
}

fn strip_search_keyword_highlight(value: String) -> String {
    value
        .replace(r#"<em class="keyword">"#, "")
        .replace("</em>", "")
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawVideoPage {
    pub cid: u64,
    pub page: u32,
    #[serde(default)]
    pub part: String,
    pub duration: u64,
    pub dimension: VideoDimension,
}

impl From<RawVideoPage> for VideoPage {
    fn from(value: RawVideoPage) -> Self {
        Self {
            cid: value.cid,
            page: value.page,
            part: value.part,
            duration_seconds: value.duration,
            dimension: value.dimension,
        }
    }
}

#[derive(Deserialize)]
pub(crate) struct RawPlaybackData {
    pub quality: u32,
    #[serde(default)]
    pub format: String,
    #[serde(default)]
    pub timelength: u64,
    pub dash: Option<RawDash>,
}

#[derive(Deserialize)]
pub(crate) struct RawDash {
    pub audio: Option<Vec<RawAudioStream>>,
    pub flac: Option<RawFlac>,
}

#[derive(Deserialize)]
pub(crate) struct RawFlac {
    pub audio: Option<RawAudioStream>,
}

#[derive(Deserialize)]
pub(crate) struct RawAudioStream {
    pub id: u32,
    #[serde(default, rename = "baseUrl")]
    pub base_url_camel: String,
    #[serde(default, rename = "base_url")]
    pub base_url_snake: String,
    #[serde(default, rename = "backupUrl")]
    pub backup_urls_camel: Vec<String>,
    #[serde(default, rename = "backup_url")]
    pub backup_urls_snake: Vec<String>,
    #[serde(default)]
    pub bandwidth: u64,
    #[serde(default, rename = "mimeType")]
    pub mime_type_camel: String,
    #[serde(default, rename = "mime_type")]
    pub mime_type_snake: String,
    #[serde(default)]
    pub codecs: String,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawFavoriteFoldersData {
    pub count: u64,
    pub list: Option<Vec<RawFavoriteFolder>>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawFavoriteFolder {
    pub id: u64,
    pub fid: u64,
    pub mid: u64,
    pub title: String,
    pub media_count: u64,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawFavoriteItemsData {
    pub info: RawFavoriteInfo,
    pub medias: Vec<RawFavoriteResource>,
    pub has_more: bool,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawFavoriteInfo {
    pub id: u64,
    pub mid: u64,
    pub title: String,
    #[serde(default)]
    pub cover: String,
    #[serde(default)]
    pub intro: String,
    pub media_count: u64,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawFavoriteResource {
    pub id: u64,
    #[serde(rename = "type")]
    pub resource_type: i64,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub cover: String,
    #[serde(default)]
    pub intro: String,
    #[serde(default)]
    pub page: u32,
    #[serde(default)]
    pub duration: u64,
    pub upper: Option<RawPlaylistUploader>,
    #[serde(default)]
    pub attr: i64,
    #[serde(default)]
    pub pubtime: i64,
    #[serde(default)]
    pub fav_time: i64,
    #[serde(default)]
    pub bv_id: String,
    #[serde(default)]
    pub bvid: String,
    pub ugc: Option<RawFavoriteUgc>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawPlaylistUploader {
    pub mid: u64,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub face: String,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawVideoViewData {
    pub bvid: String,
    #[serde(default)]
    pub aid: u64,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub pic: String,
    #[serde(default)]
    pub desc: String,
    #[serde(default)]
    pub pubdate: i64,
    #[serde(default)]
    pub duration: u64,
    pub owner: RawPlaylistUploader,
    #[serde(default)]
    pub pages: Vec<RawVideoPage>,
    pub ugc_season: Option<RawUgcSeason>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawUgcSeason {
    pub id: u64,
    pub title: String,
    #[serde(default)]
    pub cover: String,
    #[serde(default)]
    pub intro: String,
    pub mid: u64,
    #[serde(default)]
    pub sections: Vec<RawUgcSeasonSection>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawUgcSeasonSection {
    pub id: u64,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub episodes: Vec<RawUgcSeasonEpisode>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawUgcSeasonEpisode {
    pub id: u64,
    pub aid: u64,
    pub bvid: String,
    pub title: String,
    pub arc: RawUgcEpisodeArchive,
    #[serde(default)]
    pub pages: Vec<RawVideoPage>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawUgcEpisodeArchive {
    #[serde(default)]
    pub pic: String,
    #[serde(default)]
    pub desc: String,
    #[serde(default)]
    pub pubdate: i64,
    pub author: RawPlaylistUploader,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawFavoriteUgc {
    pub first_cid: u64,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawCollectionCatalogData {
    pub items_lists: RawCollectionCatalogLists,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawCollectionCatalogLists {
    pub page: RawCollectionPage,
    pub seasons_list: Vec<RawCollectionGroup>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawCollectionGroup {
    pub meta: RawCollectionMeta,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawCollectionItemsData {
    pub archives: Vec<RawCollectionArchive>,
    pub meta: RawCollectionMeta,
    pub page: RawCollectionPage,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawCollectionMeta {
    #[serde(default)]
    pub cover: String,
    #[serde(default)]
    pub description: String,
    pub mid: u64,
    pub name: String,
    #[serde(default)]
    pub ptime: i64,
    pub season_id: u64,
    pub total: u64,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawCollectionPage {
    pub page_num: u32,
    pub page_size: u32,
    pub total: u64,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RawCollectionArchive {
    pub aid: u64,
    #[serde(default)]
    pub bvid: String,
    #[serde(default)]
    pub duration: u64,
    #[serde(default)]
    pub pic: String,
    #[serde(default)]
    pub pubdate: i64,
    #[serde(default)]
    pub state: i64,
    #[serde(default)]
    pub title: String,
}

impl From<RawAudioStream> for AudioStream {
    fn from(value: RawAudioStream) -> Self {
        let base_url = if value.base_url_camel.is_empty() {
            value.base_url_snake
        } else {
            value.base_url_camel
        };
        let backup_urls = if value.backup_urls_camel.is_empty() {
            value.backup_urls_snake
        } else {
            value.backup_urls_camel
        };
        let mime_type = if value.mime_type_camel.is_empty() {
            value.mime_type_snake
        } else {
            value.mime_type_camel
        };
        Self {
            id: value.id,
            base_url,
            backup_urls,
            bandwidth: value.bandwidth,
            mime_type,
            codecs: value.codecs,
        }
    }
}
