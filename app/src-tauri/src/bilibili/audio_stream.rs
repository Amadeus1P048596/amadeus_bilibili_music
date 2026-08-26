use std::{
    collections::{HashMap, HashSet},
    io,
    net::{Ipv4Addr, SocketAddrV4, TcpListener},
    sync::{Arc, RwLock},
};

use axum::{
    body::Body,
    extract::{Path, State},
    http::{
        header::{
            ACCEPT_ENCODING, ACCEPT_RANGES, CACHE_CONTROL, CONTENT_LENGTH, CONTENT_RANGE,
            CONTENT_TYPE, ETAG, HOST, IF_RANGE, LAST_MODIFIED, RANGE, REFERER, USER_AGENT,
        },
        HeaderMap, HeaderValue, Method, Request, Response, StatusCode,
    },
    routing::get,
    Router,
};
use url::Url;
use zeroize::Zeroizing;

use super::{
    client::{BILIBILI_CONNECT_TIMEOUT, BILIBILI_REFERER, USER_AGENT as BILIBILI_USER_AGENT},
    dto::{AudioPlaybackInfo, PreparedAudioPlayback},
    error::BilibiliError,
};

const AUDIO_ROUTE_PREFIX: &str = "/audio/";
const TOKEN_BYTES: usize = 16;
const AUDIO_CAPABILITY: &str = "audio_playback";

#[derive(Clone)]
pub struct AudioStreamBridgeState {
    inner: Arc<AudioStreamBridgeInner>,
}

struct AudioStreamBridgeInner {
    port: u16,
    expected_host: String,
    client: reqwest::Client,
    sessions: RwLock<AudioStreamSessions>,
}

#[derive(Default)]
struct AudioStreamSessions {
    current: Option<AudioStreamSession>,
    prepared: Option<AudioStreamSession>,
}

struct AudioStreamSession {
    id: [u8; TOKEN_BYTES],
    streams: HashMap<[u8; TOKEN_BYTES], RemoteAudioStream>,
}

struct RemoteAudioStream {
    remote_urls: Vec<Zeroizing<String>>,
    mime_type: HeaderValue,
}

impl Clone for RemoteAudioStream {
    fn clone(&self) -> Self {
        Self {
            remote_urls: self.remote_urls.clone(),
            mime_type: self.mime_type.clone(),
        }
    }
}

impl AudioStreamBridgeState {
    pub fn start() -> io::Result<Self> {
        let listener = TcpListener::bind(SocketAddrV4::new(Ipv4Addr::LOCALHOST, 0))?;
        listener.set_nonblocking(true)?;
        let port = listener.local_addr()?.port();
        let client = reqwest::Client::builder()
            .connect_timeout(BILIBILI_CONNECT_TIMEOUT)
            // CDN media bodies may be longer than the bounded API timeout.
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .map_err(|_| {
                io::Error::new(
                    io::ErrorKind::Other,
                    "failed to initialize the in-memory audio stream client",
                )
            })?;
        let state = Self {
            inner: Arc::new(AudioStreamBridgeInner {
                port,
                expected_host: format!("127.0.0.1:{port}"),
                client,
                sessions: RwLock::new(AudioStreamSessions::default()),
            }),
        };
        let server_state = state.clone();
        tauri::async_runtime::spawn(async move {
            let Ok(listener) = tokio::net::TcpListener::from_std(listener) else {
                return;
            };
            let app = Router::new()
                .route("/audio/{token}", get(serve_audio).head(serve_audio))
                .fallback(|| async { empty_response(StatusCode::NOT_FOUND) })
                .with_state(server_state);
            let _ = axum::serve(listener, app).await;
        });
        Ok(state)
    }

    pub fn publish(&self, playback: AudioPlaybackInfo) -> Result<AudioPlaybackInfo, BilibiliError> {
        let (mut playback, validated) = validate_playback(playback)?;
        let mut sessions = self.lock_sessions()?;
        let session = self.build_session(&mut playback, validated, &sessions)?;
        sessions.current = Some(session);
        sessions.prepared = None;
        Ok(playback)
    }

    pub fn publish_prepared(
        &self,
        playback: AudioPlaybackInfo,
    ) -> Result<PreparedAudioPlayback, BilibiliError> {
        let (mut playback, validated) = validate_playback(playback)?;
        let mut sessions = self.lock_sessions()?;
        let session = self.build_session(&mut playback, validated, &sessions)?;
        let session_id = encode_token(&session.id);
        sessions.prepared = Some(session);
        Ok(PreparedAudioPlayback {
            session_id,
            playback,
        })
    }

    pub fn promote_prepared(&self, session_id: &str) -> Result<bool, BilibiliError> {
        let Some(session_id) = decode_token(session_id) else {
            return Ok(false);
        };
        let mut sessions = self.lock_sessions()?;
        if sessions.prepared.as_ref().map(|session| session.id) != Some(session_id) {
            return Ok(false);
        }
        sessions.current = sessions.prepared.take();
        Ok(true)
    }

    pub fn clear_prepared(&self) -> Result<bool, BilibiliError> {
        let mut sessions = self.lock_sessions()?;
        Ok(sessions.prepared.take().is_some())
    }

    pub fn clear_all(&self) -> Result<(), BilibiliError> {
        let mut sessions = self.lock_sessions()?;
        sessions.current = None;
        sessions.prepared = None;
        Ok(())
    }

    pub fn is_prepared_session(&self, session_id: &str) -> Result<bool, BilibiliError> {
        let Some(session_id) = decode_token(session_id) else {
            return Ok(false);
        };
        let sessions = self.inner.sessions.read().map_err(|_| {
            BilibiliError::contract(AUDIO_CAPABILITY, "audio stream registry lock was poisoned")
        })?;
        Ok(sessions.prepared.as_ref().map(|session| session.id) == Some(session_id))
    }

    pub fn is_active_local_stream_url(&self, raw_url: &str) -> bool {
        let Some(token) = self.local_stream_token(raw_url) else {
            return false;
        };
        self.stream_for_token(&token).is_some()
    }

    pub fn is_current_local_stream_url(&self, raw_url: &str) -> Result<bool, BilibiliError> {
        let Some(token) = self.local_stream_token(raw_url) else {
            return Ok(false);
        };
        let sessions = self.inner.sessions.read().map_err(|_| {
            BilibiliError::contract(AUDIO_CAPABILITY, "audio stream registry lock was poisoned")
        })?;
        Ok(sessions
            .current
            .as_ref()
            .is_some_and(|session| session.streams.contains_key(&token)))
    }

    pub fn prepared_session_matches_url(
        &self,
        session_id: &str,
        raw_url: &str,
    ) -> Result<bool, BilibiliError> {
        let Some(session_id) = decode_token(session_id) else {
            return Ok(false);
        };
        let Some(token) = self.local_stream_token(raw_url) else {
            return Ok(false);
        };
        let sessions = self.inner.sessions.read().map_err(|_| {
            BilibiliError::contract(AUDIO_CAPABILITY, "audio stream registry lock was poisoned")
        })?;
        Ok(sessions.prepared.as_ref().is_some_and(|session| {
            session.id == session_id && session.streams.contains_key(&token)
        }))
    }

    fn local_stream_token(&self, raw_url: &str) -> Option<[u8; TOKEN_BYTES]> {
        let url = Url::parse(raw_url).ok()?;
        if url.scheme() != "http"
            || url.host_str() != Some("127.0.0.1")
            || url.port() != Some(self.inner.port)
            || url.query().is_some()
            || url.fragment().is_some()
        {
            return None;
        }
        decode_token(url.path().strip_prefix(AUDIO_ROUTE_PREFIX)?)
    }

    #[cfg(test)]
    fn publish_validated(
        &self,
        mut playback: AudioPlaybackInfo,
        validated: Vec<RemoteAudioStream>,
    ) -> Result<AudioPlaybackInfo, BilibiliError> {
        let mut sessions = self.lock_sessions()?;
        let session = self.build_session(&mut playback, validated, &sessions)?;
        sessions.current = Some(session);
        sessions.prepared = None;
        Ok(playback)
    }

    fn lock_sessions(
        &self,
    ) -> Result<std::sync::RwLockWriteGuard<'_, AudioStreamSessions>, BilibiliError> {
        self.inner.sessions.write().map_err(|_| {
            BilibiliError::contract(AUDIO_CAPABILITY, "audio stream registry lock was poisoned")
        })
    }

    fn build_session(
        &self,
        playback: &mut AudioPlaybackInfo,
        validated: Vec<RemoteAudioStream>,
        sessions: &AudioStreamSessions,
    ) -> Result<AudioStreamSession, BilibiliError> {
        if playback.streams.len() != validated.len() || playback.streams.is_empty() {
            return Err(BilibiliError::contract(
                AUDIO_CAPABILITY,
                "audio stream bridge received an invalid stream set",
            ));
        }
        let mut existing = sessions.tokens();
        let session_id = unique_token(&existing)?;
        existing.insert(session_id);
        let mut streams = HashMap::with_capacity(validated.len());
        for (stream, remote) in playback.streams.iter_mut().zip(validated) {
            let token = unique_token(&existing)?;
            existing.insert(token);
            stream.base_url = self.local_stream_url(&token);
            stream.backup_urls.clear();
            streams.insert(token, remote);
        }
        Ok(AudioStreamSession {
            id: session_id,
            streams,
        })
    }

    fn local_stream_url(&self, token: &[u8; TOKEN_BYTES]) -> String {
        format!(
            "http://127.0.0.1:{}{AUDIO_ROUTE_PREFIX}{}",
            self.inner.port,
            encode_token(token),
        )
    }

    fn stream_for_token(&self, token: &[u8; TOKEN_BYTES]) -> Option<RemoteAudioStream> {
        self.inner.sessions.read().ok().and_then(|sessions| {
            sessions
                .current
                .as_ref()
                .and_then(|session| session.streams.get(token))
                .or_else(|| {
                    sessions
                        .prepared
                        .as_ref()
                        .and_then(|session| session.streams.get(token))
                })
                .cloned()
        })
    }
}

impl AudioStreamSessions {
    fn tokens(&self) -> HashSet<[u8; TOKEN_BYTES]> {
        self.current
            .iter()
            .chain(self.prepared.iter())
            .flat_map(|session| std::iter::once(&session.id).chain(session.streams.keys()))
            .copied()
            .collect()
    }
}

fn validate_playback(
    mut playback: AudioPlaybackInfo,
) -> Result<(AudioPlaybackInfo, Vec<RemoteAudioStream>), BilibiliError> {
    let mut validated = Vec::with_capacity(playback.streams.len());
    for stream in &mut playback.streams {
        let mut remote_urls = Vec::with_capacity(1 + stream.backup_urls.len());
        for remote_url in std::iter::once(std::mem::take(&mut stream.base_url))
            .chain(stream.backup_urls.drain(..))
        {
            if let Ok(remote_url) = validate_remote_audio_url(remote_url) {
                remote_urls.push(remote_url);
            }
        }
        if remote_urls.is_empty() {
            return Err(BilibiliError::contract(
                AUDIO_CAPABILITY,
                "audio stream has no allowed HTTPS CDN origin",
            ));
        }
        let mime_type = validate_audio_mime_type(&stream.mime_type)?;
        validated.push(RemoteAudioStream {
            remote_urls,
            mime_type,
        });
    }
    Ok((playback, validated))
}

async fn serve_audio(
    State(state): State<AudioStreamBridgeState>,
    Path(token): Path<String>,
    request: Request<Body>,
) -> Response<Body> {
    if request.uri().query().is_some()
        || !matches!(*request.method(), Method::GET | Method::HEAD)
        || request
            .headers()
            .get(HOST)
            .and_then(|value| value.to_str().ok())
            != Some(state.inner.expected_host.as_str())
    {
        return empty_response(StatusCode::NOT_FOUND);
    }
    let Some(token) = decode_token(&token) else {
        return empty_response(StatusCode::NOT_FOUND);
    };
    let Some(remote) = state.stream_for_token(&token) else {
        return empty_response(StatusCode::NOT_FOUND);
    };

    let mut selected_upstream = None;
    for remote_url in &remote.remote_urls {
        let upstream = state
            .inner
            .client
            .request(request.method().clone(), remote_url.as_str())
            .header(USER_AGENT, BILIBILI_USER_AGENT)
            .header(REFERER, BILIBILI_REFERER)
            .header(ACCEPT_ENCODING, "identity");
        let upstream = copy_request_header(request.headers(), upstream, RANGE);
        let upstream = copy_request_header(request.headers(), upstream, IF_RANGE);
        let Ok(upstream) = upstream.send().await else {
            continue;
        };
        if matches!(
            upstream.status(),
            StatusCode::OK | StatusCode::PARTIAL_CONTENT | StatusCode::RANGE_NOT_SATISFIABLE
        ) {
            selected_upstream = Some(upstream);
            break;
        }
    }
    let Some(upstream) = selected_upstream else {
        return empty_response(StatusCode::BAD_GATEWAY);
    };
    let status = upstream.status();

    let mut response = Response::builder()
        .status(status)
        .header(CACHE_CONTROL, "no-store")
        // The real CDN identifies DASH audio as application/octet-stream.
        // The playurl contract carries the media MIME required by WebKit.
        .header(CONTENT_TYPE, remote.mime_type);
    for name in [CONTENT_RANGE, ACCEPT_RANGES, ETAG, LAST_MODIFIED] {
        if let Some(value) = upstream.headers().get(&name) {
            response = response.header(name, value);
        }
    }
    if status != StatusCode::RANGE_NOT_SATISFIABLE {
        if let Some(value) = upstream.headers().get(CONTENT_LENGTH) {
            response = response.header(CONTENT_LENGTH, value);
        }
    }

    let body = if request.method() == Method::HEAD || status == StatusCode::RANGE_NOT_SATISFIABLE {
        Body::empty()
    } else {
        Body::from_stream(upstream.bytes_stream())
    };
    response
        .body(body)
        .unwrap_or_else(|_| empty_response(StatusCode::BAD_GATEWAY))
}

fn copy_request_header(
    source: &HeaderMap,
    target: reqwest::RequestBuilder,
    name: axum::http::header::HeaderName,
) -> reqwest::RequestBuilder {
    if let Some(value) = source.get(&name) {
        target.header(name, value)
    } else {
        target
    }
}

fn validate_remote_audio_url(raw_url: String) -> Result<Zeroizing<String>, BilibiliError> {
    let raw_url = Zeroizing::new(raw_url);
    let parsed = Url::parse(raw_url.as_str())
        .map_err(|_| BilibiliError::contract(AUDIO_CAPABILITY, "audio CDN URL is invalid"))?;
    let host = parsed.host_str().unwrap_or_default().to_ascii_lowercase();
    let is_bilivideo_subdomain = host
        .strip_suffix(".bilivideo.com")
        .is_some_and(|prefix| !prefix.is_empty());
    if parsed.scheme() != "https"
        || !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.port_or_known_default() != Some(443)
        || !is_bilivideo_subdomain
    {
        return Err(BilibiliError::contract(
            AUDIO_CAPABILITY,
            "audio CDN URL is outside the allowed HTTPS origin",
        ));
    }
    Ok(raw_url)
}

fn validate_audio_mime_type(mime_type: &str) -> Result<HeaderValue, BilibiliError> {
    if !mime_type.starts_with("audio/") {
        return Err(BilibiliError::contract(
            AUDIO_CAPABILITY,
            "audio stream MIME type is not an audio media type",
        ));
    }
    HeaderValue::from_str(mime_type)
        .map_err(|_| BilibiliError::contract(AUDIO_CAPABILITY, "audio stream MIME type is invalid"))
}

fn unique_token(existing: &HashSet<[u8; TOKEN_BYTES]>) -> Result<[u8; TOKEN_BYTES], BilibiliError> {
    loop {
        let mut token = [0_u8; TOKEN_BYTES];
        getrandom::fill(&mut token).map_err(|_| {
            BilibiliError::contract(AUDIO_CAPABILITY, "secure audio token generation failed")
        })?;
        if !existing.contains(&token) {
            return Ok(token);
        }
    }
}

fn encode_token(token: &[u8; TOKEN_BYTES]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut encoded = String::with_capacity(TOKEN_BYTES * 2);
    for byte in token {
        encoded.push(HEX[(byte >> 4) as usize] as char);
        encoded.push(HEX[(byte & 0x0f) as usize] as char);
    }
    encoded
}

fn decode_token(encoded: &str) -> Option<[u8; TOKEN_BYTES]> {
    if encoded.len() != TOKEN_BYTES * 2 || !encoded.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return None;
    }
    let mut token = [0_u8; TOKEN_BYTES];
    for (index, target) in token.iter_mut().enumerate() {
        let offset = index * 2;
        *target = u8::from_str_radix(&encoded[offset..offset + 2], 16).ok()?;
    }
    Some(token)
}

fn empty_response(status: StatusCode) -> Response<Body> {
    Response::builder()
        .status(status)
        .header(CACHE_CONTROL, "no-store")
        .body(Body::empty())
        .expect("static empty audio response must be valid")
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use axum::routing::get;

    use super::*;
    use crate::bilibili::dto::AudioStream;

    #[test]
    fn accepts_only_https_bilivideo_subdomains_on_default_port() {
        for url in [
            "https://upos-sz-mirrorcos.bilivideo.com/audio.m4s",
            "https://upos-hz-mirrorhw.bilivideo.com/audio.m4s?deadline=1",
            "https://upos-test.bilivideo.com:443/audio.m4s",
        ] {
            assert!(validate_remote_audio_url(url.to_owned()).is_ok(), "{url}");
        }
        for url in [
            "http://upos-test.bilivideo.com/audio.m4s",
            "https://bilivideo.com/audio.m4s",
            "https://evilbilivideo.com/audio.m4s",
            "https://bilivideo.com.evil.example/audio.m4s",
            "https://user@upos-test.bilivideo.com/audio.m4s",
            "https://upos-test.bilivideo.com:8443/audio.m4s",
            "https://127.0.0.1/audio.m4s",
        ] {
            assert!(validate_remote_audio_url(url.to_owned()).is_err(), "{url}");
        }
    }

    #[test]
    fn skips_a_disallowed_primary_cdn_when_an_allowed_backup_exists() {
        let bridge = AudioStreamBridgeState::start().unwrap();
        let playback = bridge
            .publish(playback_fixture(
                "https://example.mcdn.bilivideo.cn:8082/audio.m4s?secret=primary",
            ))
            .expect("allowed backup should keep playback available");
        let token = playback.streams[0]
            .base_url
            .rsplit('/')
            .next()
            .and_then(decode_token)
            .expect("loopback token");
        let stored = bridge.stream_for_token(&token).expect("stored stream");
        assert_eq!(stored.remote_urls.len(), 1);
        assert!(stored.remote_urls[0].contains("mirrorhw.bilivideo.com"));
    }

    #[test]
    fn rejects_a_stream_when_every_cdn_origin_is_disallowed() {
        let bridge = AudioStreamBridgeState::start().unwrap();
        let mut fixture =
            playback_fixture("https://example.mcdn.bilivideo.cn:8082/audio.m4s?secret=primary");
        fixture.streams[0].backup_urls =
            vec!["https://untrusted.example/audio.m4s?secret=backup".to_owned()];
        assert!(bridge.publish(fixture).is_err());
    }

    #[test]
    fn serializes_only_loopback_urls_and_revokes_the_previous_quality_tokens() {
        let bridge = AudioStreamBridgeState::start().unwrap();
        let mut first_fixture =
            playback_fixture("https://upos-sz-mirrorcos.bilivideo.com/audio.m4s?secret=remote-one");
        first_fixture.streams.push(AudioStream {
            id: 30232,
            base_url: "https://upos-hz-mirrorhw.bilivideo.com/audio.m4s?secret=second-quality"
                .to_owned(),
            backup_urls: Vec::new(),
            bandwidth: 132_000,
            mime_type: "audio/mp4".to_owned(),
            codecs: "mp4a.40.2".to_owned(),
        });
        let first = bridge.publish(first_fixture).unwrap();
        let first_urls: Vec<String> = first
            .streams
            .iter()
            .map(|stream| stream.base_url.clone())
            .collect();
        let serialized = serde_json::to_string(&first).unwrap();
        assert!(serialized.contains("http://127.0.0.1:"));
        assert!(!serialized.contains("bilivideo.com"));
        assert!(!serialized.contains("remote-one"));
        assert!(!serialized.contains("secret=backup"));
        assert!(!serialized.contains("second-quality"));
        assert_ne!(first_urls[0], first_urls[1]);
        assert!(first
            .streams
            .iter()
            .all(|stream| stream.backup_urls.is_empty()));

        let first_token = first_urls[0].rsplit('/').next().unwrap();
        let stored = bridge
            .stream_for_token(&decode_token(first_token).unwrap())
            .unwrap();
        assert_eq!(stored.remote_urls.len(), 2);

        let second = bridge
            .publish(playback_fixture(
                "https://upos-sz-mirrorcos.bilivideo.com/audio.m4s?secret=remote-two",
            ))
            .unwrap();
        assert_ne!(first_urls[0], second.streams[0].base_url);
        for first_url in first_urls {
            let first_token = first_url.rsplit('/').next().unwrap();
            assert!(bridge
                .stream_for_token(&decode_token(first_token).unwrap())
                .is_none());
        }
    }

    #[test]
    fn prepared_session_preserves_current_and_replaces_only_previous_prepared() {
        let bridge = AudioStreamBridgeState::start().unwrap();
        let current = bridge
            .publish(playback_fixture(
                "https://upos-sz-mirrorcos.bilivideo.com/audio.m4s?secret=current",
            ))
            .unwrap();
        let current_token =
            decode_token(current.streams[0].base_url.rsplit('/').next().unwrap()).unwrap();

        let first_prepared = bridge
            .publish_prepared(playback_fixture(
                "https://upos-hz-mirrorhw.bilivideo.com/audio.m4s?secret=prepared-one",
            ))
            .unwrap();
        let first_prepared_token = decode_token(
            first_prepared.playback.streams[0]
                .base_url
                .rsplit('/')
                .next()
                .unwrap(),
        )
        .unwrap();
        assert!(bridge.is_active_local_stream_url(&current.streams[0].base_url));
        assert!(bridge.is_active_local_stream_url(&first_prepared.playback.streams[0].base_url));
        assert!(bridge
            .is_current_local_stream_url(&current.streams[0].base_url)
            .unwrap());
        assert!(!bridge
            .is_current_local_stream_url(&first_prepared.playback.streams[0].base_url)
            .unwrap());
        assert!(bridge
            .prepared_session_matches_url(
                &first_prepared.session_id,
                &first_prepared.playback.streams[0].base_url,
            )
            .unwrap());
        assert!(!bridge
            .prepared_session_matches_url(&first_prepared.session_id, &current.streams[0].base_url,)
            .unwrap());
        assert!(!bridge.is_active_local_stream_url("https://example.invalid/audio"));
        assert!(bridge.stream_for_token(&current_token).is_some());
        assert!(bridge.stream_for_token(&first_prepared_token).is_some());

        let second_prepared = bridge
            .publish_prepared(playback_fixture(
                "https://upos-hz-mirrorhw.bilivideo.com/audio.m4s?secret=prepared-two",
            ))
            .unwrap();
        let second_prepared_token = decode_token(
            second_prepared.playback.streams[0]
                .base_url
                .rsplit('/')
                .next()
                .unwrap(),
        )
        .unwrap();
        assert!(bridge.stream_for_token(&current_token).is_some());
        assert!(bridge.stream_for_token(&first_prepared_token).is_none());
        assert!(bridge.stream_for_token(&second_prepared_token).is_some());
        assert!(!bridge.promote_prepared(&first_prepared.session_id).unwrap());
    }

    #[test]
    fn promoting_prepared_revokes_old_current_and_keeps_prepared_tokens() {
        let bridge = AudioStreamBridgeState::start().unwrap();
        let current = bridge
            .publish(playback_fixture(
                "https://upos-sz-mirrorcos.bilivideo.com/audio.m4s?secret=current",
            ))
            .unwrap();
        let current_token =
            decode_token(current.streams[0].base_url.rsplit('/').next().unwrap()).unwrap();
        let prepared = bridge
            .publish_prepared(playback_fixture(
                "https://upos-hz-mirrorhw.bilivideo.com/audio.m4s?secret=prepared",
            ))
            .unwrap();
        let prepared_token = decode_token(
            prepared.playback.streams[0]
                .base_url
                .rsplit('/')
                .next()
                .unwrap(),
        )
        .unwrap();

        assert!(bridge.promote_prepared(&prepared.session_id).unwrap());
        assert!(bridge.stream_for_token(&current_token).is_none());
        assert!(bridge.stream_for_token(&prepared_token).is_some());
        assert!(!bridge.clear_prepared().unwrap());
    }

    #[tokio::test]
    async fn falls_back_in_order_and_proxies_range_without_cookie() {
        let observed = Arc::new(Mutex::new(Vec::<(String, HeaderMap)>::new()));
        let observed_for_handler = Arc::clone(&observed);
        let upstream = Router::new().route(
            "/{path}",
            get(move |request: Request<Body>| {
                let observed = Arc::clone(&observed_for_handler);
                async move {
                    let path = request.uri().path().to_owned();
                    observed
                        .lock()
                        .unwrap()
                        .push((path.clone(), request.headers().clone()));
                    if path == "/primary.m4s" {
                        return Response::builder()
                            .status(StatusCode::FORBIDDEN)
                            .body(Body::empty())
                            .unwrap();
                    }
                    Response::builder()
                        .status(StatusCode::PARTIAL_CONTENT)
                        .header(CONTENT_TYPE, "application/octet-stream")
                        .header(CONTENT_LENGTH, "4")
                        .header(CONTENT_RANGE, "bytes 0-3/8")
                        .header(ACCEPT_RANGES, "bytes")
                        .header(ETAG, "fixture-etag")
                        .header(LAST_MODIFIED, "Mon, 11 Aug 2025 00:00:00 GMT")
                        .body(Body::from("ABCD"))
                        .unwrap()
                }
            }),
        );
        let upstream_listener = tokio::net::TcpListener::bind((Ipv4Addr::LOCALHOST, 0))
            .await
            .unwrap();
        let upstream_port = upstream_listener.local_addr().unwrap().port();
        tokio::spawn(async move {
            let _ = axum::serve(upstream_listener, upstream).await;
        });

        let bridge = AudioStreamBridgeState::start().unwrap();
        let remote = RemoteAudioStream {
            remote_urls: vec![
                Zeroizing::new(format!("http://127.0.0.1:{upstream_port}/primary.m4s")),
                Zeroizing::new(format!("http://127.0.0.1:{upstream_port}/backup.m4s")),
            ],
            mime_type: HeaderValue::from_static("audio/mp4"),
        };
        let playback = bridge
            .publish_validated(playback_fixture(""), vec![remote])
            .unwrap();
        let response = reqwest::Client::new()
            .get(&playback.streams[0].base_url)
            .header(RANGE, "bytes=0-3")
            .header(IF_RANGE, "fixture-etag")
            .send()
            .await
            .unwrap();

        assert_eq!(response.status(), StatusCode::PARTIAL_CONTENT);
        assert_eq!(response.headers().get(CONTENT_TYPE).unwrap(), "audio/mp4");
        assert_eq!(response.headers().get(CONTENT_LENGTH).unwrap(), "4");
        assert_eq!(
            response.headers().get(CONTENT_RANGE).unwrap(),
            "bytes 0-3/8"
        );
        assert_eq!(response.headers().get(ACCEPT_RANGES).unwrap(), "bytes");
        assert_eq!(response.headers().get(CACHE_CONTROL).unwrap(), "no-store");
        assert_eq!(response.bytes().await.unwrap().as_ref(), b"ABCD");

        let captured = observed.lock().unwrap();
        assert_eq!(
            captured
                .iter()
                .map(|(path, _)| path.as_str())
                .collect::<Vec<_>>(),
            vec!["/primary.m4s", "/backup.m4s"]
        );
        for (_, headers) in captured.iter() {
            assert_eq!(headers.get(REFERER).unwrap(), BILIBILI_REFERER);
            assert_eq!(headers.get(USER_AGENT).unwrap(), BILIBILI_USER_AGENT);
            assert_eq!(headers.get(ACCEPT_ENCODING).unwrap(), "identity");
            assert_eq!(headers.get(RANGE).unwrap(), "bytes=0-3");
            assert_eq!(headers.get(IF_RANGE).unwrap(), "fixture-etag");
            assert!(headers.get("cookie").is_none());
            assert!(headers.get("authorization").is_none());
        }
    }

    #[tokio::test]
    async fn rejects_wrong_host_query_and_old_or_unknown_tokens_without_a_body() {
        let bridge = AudioStreamBridgeState::start().unwrap();
        let playback = bridge
            .publish(playback_fixture("https://upos-a.bilivideo.com/audio.m4s"))
            .unwrap();
        let url = playback.streams[0].base_url.clone();
        let client = reqwest::Client::new();

        let wrong_host = client
            .get(&url)
            .header(HOST, "localhost")
            .send()
            .await
            .unwrap();
        assert_eq!(wrong_host.status(), StatusCode::NOT_FOUND);
        assert!(wrong_host.bytes().await.unwrap().is_empty());

        let query = client.get(format!("{url}?raw=1")).send().await.unwrap();
        assert_eq!(query.status(), StatusCode::NOT_FOUND);
        assert!(query.bytes().await.unwrap().is_empty());

        let unknown = client
            .get(format!(
                "http://127.0.0.1:{}/audio/00000000000000000000000000000000",
                bridge.inner.port
            ))
            .send()
            .await
            .unwrap();
        assert_eq!(unknown.status(), StatusCode::NOT_FOUND);
        assert!(unknown.bytes().await.unwrap().is_empty());
    }

    #[tokio::test]
    #[ignore = "live Bilibili network probe; run explicitly before a release candidate"]
    async fn live_bilibili_audio_proxy_returns_a_partial_audio_range() {
        const BVID: &str = "BV1JXz6B2E6N";
        const CID: u64 = 35_582_250_037;

        let bilibili = crate::bilibili::client::BilibiliState::new();
        let playback = bilibili.resolve_audio(BVID, CID).await.unwrap();
        let bridge = AudioStreamBridgeState::start().unwrap();
        let published = bridge.publish(playback).unwrap();
        let local_url = &published.streams[0].base_url;

        assert!(local_url.starts_with("http://127.0.0.1:"));
        assert!(!local_url.contains("bilivideo.com"));

        let response = reqwest::Client::new()
            .get(local_url)
            .header(RANGE, "bytes=0-1023")
            .send()
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::PARTIAL_CONTENT);
        assert_eq!(response.headers().get(CONTENT_TYPE).unwrap(), "audio/mp4");
        assert_eq!(response.headers().get(CONTENT_LENGTH).unwrap(), "1024");
        assert_eq!(response.bytes().await.unwrap().len(), 1024);
    }

    fn playback_fixture(remote_url: &str) -> AudioPlaybackInfo {
        AudioPlaybackInfo {
            bvid: "BV1fixture01".to_owned(),
            cid: 62131,
            quality: 80,
            format: "dash".to_owned(),
            duration_millis: 120_000,
            streams: vec![AudioStream {
                id: 30280,
                base_url: remote_url.to_owned(),
                backup_urls: vec![
                    "https://upos-hz-mirrorhw.bilivideo.com/audio.m4s?secret=backup".to_owned(),
                ],
                bandwidth: 192_000,
                mime_type: "audio/mp4".to_owned(),
                codecs: "mp4a.40.2".to_owned(),
            }],
        }
    }
}
