use std::cell::RefCell;

use objc2::{rc::Retained, MainThreadMarker};
use objc2_av_foundation::{
    AVPlayer, AVPlayerItem, AVPlayerItemStatus, AVPlayerStatus, AVPlayerTimeControlStatus,
};
use objc2_core_media::CMTime;
use objc2_foundation::{NSString, NSURL};

use super::model::{
    NativeCurrentTrackRequest, NativePlaybackAdvanceResult, NativePlaybackCapabilities,
    NativePlaybackEvent, NativePlaybackEventKind, NativePlaybackObservation,
    NativePlaybackOutputPolicy, NativePlaybackPhase, NativePlaybackSnapshot,
    NativePlaybackTrackSlot, NativePreparedTrackRequest,
};

const BACKEND: &str = "dual_avplayer";

thread_local! {
    static PLAYER: RefCell<Option<MacOsNativePlayer>> = const { RefCell::new(None) };
}

struct MacOsNativePlayer {
    player: Retained<AVPlayer>,
    prepared_player: Retained<AVPlayer>,
    current_item: Option<Retained<AVPlayerItem>>,
    prepared_item: Option<Retained<AVPlayerItem>>,
    current_track_key: Option<String>,
    prepared_track_key: Option<String>,
    prepared_stream_session_id: Option<String>,
    prepared_start_seconds: Option<f64>,
    desired_playing: bool,
    output_policy: NativePlaybackOutputPolicy,
    volume: f32,
    last_observed_phase: NativePlaybackPhase,
    last_observed_current_track_key: Option<String>,
    last_observed_current_status: Option<ItemStatusObservation>,
    last_observed_prepared_status: Option<ItemStatusObservation>,
    time_event_ticks: u8,
}

#[derive(Clone, Debug, PartialEq, Eq)]
struct ItemStatusObservation {
    track_key: String,
    status: isize,
    likely_to_keep_up: bool,
}

struct NaturalTransition {
    ended_track_key: String,
    prepared_stream_session_id: Option<String>,
}

pub fn capabilities() -> NativePlaybackCapabilities {
    NativePlaybackCapabilities {
        backend: BACKEND,
        available: true,
        default_output_policy: NativePlaybackOutputPolicy::Continuous,
        supported_output_policies: vec![NativePlaybackOutputPolicy::Continuous],
    }
}

pub fn load_current(request: NativeCurrentTrackRequest) -> Result<NativePlaybackSnapshot, String> {
    with_player(|native| native.load_current(request))
}

pub fn prepare_next(request: NativePreparedTrackRequest) -> Result<NativePlaybackSnapshot, String> {
    with_player(|native| native.prepare_next(request))
}

pub fn advance_to_prepared(autoplay: bool) -> Result<NativePlaybackAdvanceResult, String> {
    with_player(|native| native.advance_to_prepared(autoplay))
}

pub fn clear_prepared() -> Result<NativePlaybackSnapshot, String> {
    with_player(|native| {
        native.clear_prepared();
        Ok(native.snapshot())
    })
}

pub fn play() -> Result<NativePlaybackSnapshot, String> {
    with_player(|native| {
        native.desired_playing = true;
        unsafe { native.player.play() };
        Ok(native.snapshot())
    })
}

pub fn pause() -> Result<NativePlaybackSnapshot, String> {
    with_player(|native| {
        native.desired_playing = false;
        unsafe { native.player.pause() };
        Ok(native.snapshot())
    })
}

pub fn seek(seconds: f64) -> Result<NativePlaybackSnapshot, String> {
    if !seconds.is_finite() || seconds < 0.0 {
        return Err("native playback seek position must be a non-negative number".to_owned());
    }
    with_player(|native| {
        if native.current_item.is_none() {
            return Err("native player has no current track to seek".to_owned());
        }
        unsafe {
            native.player.seekToTime(CMTime::with_seconds(seconds, 600));
        }
        Ok(native.snapshot())
    })
}

pub fn stop() -> Result<NativePlaybackSnapshot, String> {
    with_player(|native| {
        unsafe {
            native.player.pause();
            native.prepared_player.pause();
            native.player.replaceCurrentItemWithPlayerItem(None);
            native
                .prepared_player
                .replaceCurrentItemWithPlayerItem(None);
        }
        native.current_item = None;
        native.prepared_item = None;
        native.current_track_key = None;
        native.prepared_track_key = None;
        native.prepared_stream_session_id = None;
        native.prepared_start_seconds = None;
        native.desired_playing = false;
        Ok(native.snapshot())
    })
}

pub fn set_volume(volume: f32) -> Result<NativePlaybackSnapshot, String> {
    if !volume.is_finite() || !(0.0..=1.0).contains(&volume) {
        return Err("native playback volume must be between 0 and 1".to_owned());
    }
    with_player(|native| {
        native.volume = volume;
        unsafe {
            native.player.setVolume(volume);
            native.prepared_player.setVolume(volume);
        };
        Ok(native.snapshot())
    })
}

pub fn set_output_policy(
    policy: NativePlaybackOutputPolicy,
) -> Result<NativePlaybackSnapshot, String> {
    if policy == NativePlaybackOutputPolicy::BitPerfect {
        return Err(
            "bit-perfect native output is not available in the dual AVPlayer slice".to_owned(),
        );
    }
    with_player(|native| {
        native.output_policy = policy;
        Ok(native.snapshot())
    })
}

pub fn snapshot() -> Result<NativePlaybackSnapshot, String> {
    with_player(|native| Ok(native.snapshot()))
}

pub fn observe() -> Result<NativePlaybackObservation, String> {
    with_player(|native| Ok(native.observe()))
}

fn with_player<T>(
    operation: impl FnOnce(&mut MacOsNativePlayer) -> Result<T, String>,
) -> Result<T, String> {
    let mtm = MainThreadMarker::new()
        .ok_or_else(|| "native playback operation must run on the main thread".to_owned())?;
    PLAYER.with_borrow_mut(|player| {
        if player.is_none() {
            *player = Some(MacOsNativePlayer::new(mtm));
        }
        operation(player.as_mut().expect("native player initialized"))
    })
}

impl MacOsNativePlayer {
    fn new(mtm: MainThreadMarker) -> Self {
        let player = unsafe { AVPlayer::new(mtm) };
        let prepared_player = unsafe { AVPlayer::new(mtm) };
        unsafe {
            player.setAutomaticallyWaitsToMinimizeStalling(true);
            prepared_player.setAutomaticallyWaitsToMinimizeStalling(true);
            player.setVolume(1.0);
            prepared_player.setVolume(1.0);
        }
        Self {
            player,
            prepared_player,
            current_item: None,
            prepared_item: None,
            current_track_key: None,
            prepared_track_key: None,
            prepared_stream_session_id: None,
            prepared_start_seconds: None,
            desired_playing: false,
            output_policy: NativePlaybackOutputPolicy::Continuous,
            volume: 1.0,
            last_observed_phase: NativePlaybackPhase::Idle,
            last_observed_current_track_key: None,
            last_observed_current_status: None,
            last_observed_prepared_status: None,
            time_event_ticks: 0,
        }
    }

    fn load_current(
        &mut self,
        request: NativeCurrentTrackRequest,
    ) -> Result<NativePlaybackSnapshot, String> {
        validate_start_seconds(request.start_seconds)?;
        let item = player_item(&request.stream_url, 0.0)?;
        unsafe {
            self.player.pause();
            self.prepared_player.pause();
            self.player.replaceCurrentItemWithPlayerItem(Some(&item));
            self.prepared_player.replaceCurrentItemWithPlayerItem(None);
            if let Some(start_seconds) = request.start_seconds {
                self.player
                    .seekToTime(CMTime::with_seconds(start_seconds, 600));
            }
        }
        self.current_item = Some(item);
        self.prepared_item = None;
        self.current_track_key = Some(request.track_key);
        self.prepared_track_key = None;
        self.prepared_stream_session_id = None;
        self.prepared_start_seconds = None;
        if request.autoplay {
            unsafe { self.player.play() };
        }
        self.desired_playing = request.autoplay;
        Ok(self.snapshot())
    }

    fn prepare_next(
        &mut self,
        request: NativePreparedTrackRequest,
    ) -> Result<NativePlaybackSnapshot, String> {
        if self.current_item.is_none() {
            return Err("cannot prepare a next track without a current track".to_owned());
        }
        validate_start_seconds(request.start_seconds)?;
        let item = player_item(&request.stream_url, 8.0)?;
        unsafe {
            self.prepared_player.pause();
            self.prepared_player
                .replaceCurrentItemWithPlayerItem(Some(&item));
        }
        self.prepared_item = Some(item);
        self.prepared_track_key = Some(request.track_key);
        self.prepared_stream_session_id = Some(request.stream_session_id);
        self.prepared_start_seconds = request.start_seconds;
        self.last_observed_prepared_status = None;
        Ok(self.snapshot())
    }

    fn advance_to_prepared(
        &mut self,
        autoplay: bool,
    ) -> Result<NativePlaybackAdvanceResult, String> {
        let prepared_item = self
            .prepared_item
            .take()
            .ok_or_else(|| "native player has no prepared track".to_owned())?;
        let prepared_track_key = self
            .prepared_track_key
            .take()
            .ok_or_else(|| "prepared track key is missing".to_owned())?;
        let stream_session_id = self
            .prepared_stream_session_id
            .take()
            .ok_or_else(|| "prepared stream session identity is missing".to_owned())?;
        unsafe {
            self.player.pause();
            std::mem::swap(&mut self.player, &mut self.prepared_player);
            if autoplay {
                self.player.play();
            }
            self.prepared_player.pause();
            self.prepared_player.replaceCurrentItemWithPlayerItem(None);
        }
        self.current_item = Some(prepared_item);
        self.current_track_key = Some(prepared_track_key);
        self.prepared_start_seconds = None;
        self.desired_playing = autoplay;
        self.last_observed_phase = NativePlaybackPhase::Idle;
        self.last_observed_current_status = None;
        Ok(NativePlaybackAdvanceResult {
            stream_session_id,
            snapshot: self.snapshot(),
        })
    }

    fn clear_prepared(&mut self) {
        unsafe {
            self.prepared_player.pause();
            self.prepared_player.replaceCurrentItemWithPlayerItem(None);
        }
        self.prepared_item = None;
        self.prepared_track_key = None;
        self.prepared_stream_session_id = None;
        self.prepared_start_seconds = None;
        self.last_observed_prepared_status = None;
    }

    fn snapshot(&self) -> NativePlaybackSnapshot {
        let phase = unsafe {
            if self.player.status() == AVPlayerStatus::Failed {
                NativePlaybackPhase::Failed
            } else {
                match self.player.timeControlStatus() {
                    AVPlayerTimeControlStatus::Playing => NativePlaybackPhase::Playing,
                    AVPlayerTimeControlStatus::WaitingToPlayAtSpecifiedRate => {
                        NativePlaybackPhase::Waiting
                    }
                    _ if self.current_item.is_some() && self.player.rate() == 0.0 => {
                        NativePlaybackPhase::Paused
                    }
                    _ if self.current_item.is_some() => NativePlaybackPhase::Loaded,
                    _ => NativePlaybackPhase::Idle,
                }
            }
        };
        let current_seconds = unsafe { self.player.currentTime().seconds() };
        let duration_seconds = self.current_item.as_ref().and_then(|item| {
            let seconds = unsafe { item.duration().seconds() };
            seconds.is_finite().then_some(seconds)
        });
        NativePlaybackSnapshot {
            backend: BACKEND,
            phase,
            current_track_key: self.current_track_key.clone(),
            prepared_track_key: self.prepared_track_key.clone(),
            prepared_stream_session_id: self.prepared_stream_session_id.clone(),
            output_policy: self.output_policy,
            current_seconds: current_seconds
                .is_finite()
                .then_some(current_seconds)
                .unwrap_or(0.0),
            duration_seconds,
            volume: self.volume,
        }
    }

    fn observe(&mut self) -> NativePlaybackObservation {
        let prepared_seek_pending = self.apply_prepared_start_if_needed();
        let natural_transition = self.synchronize_natural_transition();
        let snapshot = self.snapshot();
        let mut events = Vec::new();

        if let Some(transition) = &natural_transition {
            events.push(playback_event(
                NativePlaybackEventKind::Ended,
                NativePlaybackTrackSlot::Current,
                Some(transition.ended_track_key.clone()),
                transition.prepared_stream_session_id.clone(),
                None,
                &snapshot,
            ));
        }

        if natural_transition.is_some()
            || self.last_observed_current_track_key != snapshot.current_track_key
        {
            events.push(playback_event(
                NativePlaybackEventKind::CurrentItemChange,
                NativePlaybackTrackSlot::Current,
                snapshot.current_track_key.clone(),
                natural_transition
                    .as_ref()
                    .and_then(|transition| transition.prepared_stream_session_id.clone()),
                None,
                &snapshot,
            ));
            self.last_observed_current_track_key = snapshot.current_track_key.clone();
        }

        let current_status = self
            .item_status_observation(self.current_track_key.as_ref(), self.current_item.as_ref());
        if self.last_observed_current_status != current_status {
            if let Some(observation) = &current_status {
                if observation.status == AVPlayerItemStatus::ReadyToPlay.0
                    && observation.likely_to_keep_up
                {
                    events.push(playback_event(
                        NativePlaybackEventKind::Ready,
                        NativePlaybackTrackSlot::Current,
                        Some(observation.track_key.clone()),
                        None,
                        None,
                        &snapshot,
                    ));
                } else if observation.status == AVPlayerItemStatus::Failed.0 {
                    events.push(playback_event(
                        NativePlaybackEventKind::Error,
                        NativePlaybackTrackSlot::Current,
                        Some(observation.track_key.clone()),
                        None,
                        Some("AVPlayerItem failed to load the current track".to_owned()),
                        &snapshot,
                    ));
                }
            }
            self.last_observed_current_status = current_status;
        }

        let mut prepared_status = self.item_status_observation(
            self.prepared_track_key.as_ref(),
            self.prepared_item.as_ref(),
        );
        if prepared_seek_pending {
            if let Some(status) = &mut prepared_status {
                status.likely_to_keep_up = false;
            }
        }
        if self.last_observed_prepared_status != prepared_status {
            if let Some(observation) = &prepared_status {
                if observation.status == AVPlayerItemStatus::ReadyToPlay.0
                    && observation.likely_to_keep_up
                {
                    events.push(playback_event(
                        NativePlaybackEventKind::Ready,
                        NativePlaybackTrackSlot::Prepared,
                        Some(observation.track_key.clone()),
                        self.prepared_stream_session_id.clone(),
                        None,
                        &snapshot,
                    ));
                } else if observation.status == AVPlayerItemStatus::Failed.0 {
                    events.push(playback_event(
                        NativePlaybackEventKind::Error,
                        NativePlaybackTrackSlot::Prepared,
                        Some(observation.track_key.clone()),
                        self.prepared_stream_session_id.clone(),
                        Some("AVPlayerItem failed to load the prepared track".to_owned()),
                        &snapshot,
                    ));
                }
            }
            self.last_observed_prepared_status = prepared_status;
        }

        let phase_changed = self.last_observed_phase != snapshot.phase;
        if phase_changed {
            let phase_event = match snapshot.phase {
                NativePlaybackPhase::Waiting => Some(NativePlaybackEventKind::Waiting),
                NativePlaybackPhase::Playing => Some(NativePlaybackEventKind::Playing),
                NativePlaybackPhase::Paused => Some(NativePlaybackEventKind::Paused),
                NativePlaybackPhase::Failed => Some(NativePlaybackEventKind::Error),
                NativePlaybackPhase::Idle | NativePlaybackPhase::Loaded => None,
            };
            if let Some(kind) = phase_event {
                let is_duplicate_item_error = kind == NativePlaybackEventKind::Error
                    && events.iter().any(|event| {
                        event.kind == NativePlaybackEventKind::Error
                            && event.slot == NativePlaybackTrackSlot::Current
                    });
                if !is_duplicate_item_error {
                    events.push(playback_event(
                        kind,
                        NativePlaybackTrackSlot::Current,
                        snapshot.current_track_key.clone(),
                        None,
                        (kind == NativePlaybackEventKind::Error)
                            .then(|| "AVPlayer failed".to_owned()),
                        &snapshot,
                    ));
                }
            }
            self.last_observed_phase = snapshot.phase;
        }

        self.time_event_ticks = self.time_event_ticks.saturating_add(1);
        let should_emit_time = snapshot.current_track_key.is_some()
            && (phase_changed
                || (snapshot.phase == NativePlaybackPhase::Playing && self.time_event_ticks >= 5));
        if should_emit_time {
            self.time_event_ticks = 0;
            events.push(playback_event(
                NativePlaybackEventKind::Time,
                NativePlaybackTrackSlot::Current,
                snapshot.current_track_key.clone(),
                None,
                None,
                &snapshot,
            ));
        }

        NativePlaybackObservation {
            events,
            naturally_advanced_stream_session_id: natural_transition
                .and_then(|transition| transition.prepared_stream_session_id),
        }
    }

    fn synchronize_natural_transition(&mut self) -> Option<NaturalTransition> {
        let current_item = self.current_item.as_ref()?;
        let duration = unsafe { current_item.duration().seconds() };
        let current_seconds = unsafe { self.player.currentTime().seconds() };
        let ended = duration.is_finite()
            && duration > 0.0
            && current_seconds.is_finite()
            && current_seconds >= duration - 0.15
            && self.desired_playing
            && unsafe { self.player.rate() == 0.0 };
        if !ended {
            return None;
        }
        let ended_track_key = self.current_track_key.take()?;
        if self.prepared_is_ready() {
            let prepared_stream_session_id = self.prepared_stream_session_id.take();
            self.current_item = self.prepared_item.take();
            self.current_track_key = self.prepared_track_key.take();
            self.prepared_start_seconds = None;
            unsafe {
                self.player.pause();
                std::mem::swap(&mut self.player, &mut self.prepared_player);
                self.player.play();
                self.prepared_player.pause();
                self.prepared_player.replaceCurrentItemWithPlayerItem(None);
            }
            self.last_observed_phase = NativePlaybackPhase::Idle;
            self.last_observed_current_status = None;
            self.desired_playing = true;
            return Some(NaturalTransition {
                ended_track_key,
                prepared_stream_session_id,
            });
        }
        unsafe {
            self.player.pause();
            self.player.replaceCurrentItemWithPlayerItem(None);
        }
        self.current_item = None;
        self.desired_playing = false;
        Some(NaturalTransition {
            ended_track_key,
            prepared_stream_session_id: None,
        })
    }

    fn prepared_is_ready(&self) -> bool {
        self.prepared_item.as_ref().is_some_and(|item| unsafe {
            item.status() == AVPlayerItemStatus::ReadyToPlay && item.isPlaybackLikelyToKeepUp()
        }) && self.prepared_start_seconds.is_none()
    }

    fn apply_prepared_start_if_needed(&mut self) -> bool {
        let Some(target_seconds) = self.prepared_start_seconds else {
            return false;
        };
        let Some(item) = self.prepared_item.as_ref() else {
            self.prepared_start_seconds = None;
            return false;
        };
        if unsafe { item.status() != AVPlayerItemStatus::ReadyToPlay } {
            return true;
        }
        let current_seconds = unsafe { self.prepared_player.currentTime().seconds() };
        if current_seconds.is_finite() && (current_seconds - target_seconds).abs() <= 0.25 {
            self.prepared_start_seconds = None;
            return false;
        }
        unsafe {
            self.prepared_player
                .seekToTime(CMTime::with_seconds(target_seconds, 600));
        }
        true
    }

    fn item_status_observation(
        &self,
        track_key: Option<&String>,
        item: Option<&Retained<AVPlayerItem>>,
    ) -> Option<ItemStatusObservation> {
        Some(ItemStatusObservation {
            track_key: track_key?.clone(),
            status: unsafe { item?.status().0 },
            likely_to_keep_up: unsafe { item?.isPlaybackLikelyToKeepUp() },
        })
    }
}

fn playback_event(
    kind: NativePlaybackEventKind,
    slot: NativePlaybackTrackSlot,
    track_key: Option<String>,
    stream_session_id: Option<String>,
    message: Option<String>,
    snapshot: &NativePlaybackSnapshot,
) -> NativePlaybackEvent {
    NativePlaybackEvent {
        kind,
        slot,
        track_key,
        stream_session_id,
        message,
        snapshot: snapshot.clone(),
    }
}

fn player_item(
    stream_url: &str,
    forward_buffer_seconds: f64,
) -> Result<Retained<AVPlayerItem>, String> {
    let mtm = MainThreadMarker::new()
        .ok_or_else(|| "native playback item must be created on the main thread".to_owned())?;
    let url_string = NSString::from_str(stream_url);
    let url = NSURL::URLWithString(&url_string)
        .ok_or_else(|| "native playback stream URL is invalid".to_owned())?;
    let item = unsafe { AVPlayerItem::playerItemWithURL(&url, mtm) };
    unsafe {
        item.setPreferredForwardBufferDuration(forward_buffer_seconds);
    }
    Ok(item)
}

fn validate_start_seconds(start_seconds: Option<f64>) -> Result<(), String> {
    if start_seconds.is_some_and(|seconds| !seconds.is_finite() || seconds < 0.0) {
        Err("native playback start time must be a non-negative number".to_owned())
    } else {
        Ok(())
    }
}
