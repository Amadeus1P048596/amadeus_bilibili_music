use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum NativePlaybackOutputPolicy {
    #[default]
    Continuous,
    BitPerfect,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum NativePlaybackPhase {
    Idle,
    Loaded,
    Waiting,
    Playing,
    Paused,
    Failed,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum NativePlaybackEventKind {
    Ready,
    Waiting,
    Playing,
    Paused,
    Ended,
    Error,
    Time,
    CurrentItemChange,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum NativePlaybackTrackSlot {
    Current,
    Prepared,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeCurrentTrackRequest {
    pub track_key: String,
    pub stream_url: String,
    #[serde(default)]
    pub start_seconds: Option<f64>,
    #[serde(default)]
    pub autoplay: bool,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativePreparedTrackRequest {
    pub track_key: String,
    pub stream_url: String,
    pub stream_session_id: String,
    #[serde(default)]
    pub start_seconds: Option<f64>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativePlaybackCapabilities {
    pub backend: &'static str,
    pub available: bool,
    pub default_output_policy: NativePlaybackOutputPolicy,
    pub supported_output_policies: Vec<NativePlaybackOutputPolicy>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativePlaybackSnapshot {
    pub backend: &'static str,
    pub phase: NativePlaybackPhase,
    pub current_track_key: Option<String>,
    pub prepared_track_key: Option<String>,
    pub prepared_stream_session_id: Option<String>,
    pub output_policy: NativePlaybackOutputPolicy,
    pub current_seconds: f64,
    pub duration_seconds: Option<f64>,
    pub volume: f32,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativePlaybackEvent {
    pub kind: NativePlaybackEventKind,
    pub slot: NativePlaybackTrackSlot,
    pub track_key: Option<String>,
    pub stream_session_id: Option<String>,
    pub message: Option<String>,
    pub snapshot: NativePlaybackSnapshot,
}

pub(crate) struct NativePlaybackObservation {
    pub events: Vec<NativePlaybackEvent>,
    pub naturally_advanced_stream_session_id: Option<String>,
}

pub(crate) struct NativePlaybackAdvanceResult {
    pub stream_session_id: String,
    pub snapshot: NativePlaybackSnapshot,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn continuous_is_the_default_output_policy() {
        assert_eq!(
            NativePlaybackOutputPolicy::default(),
            NativePlaybackOutputPolicy::Continuous
        );
    }

    #[test]
    fn output_policies_use_stable_protocol_names() {
        assert_eq!(
            serde_json::to_string(&NativePlaybackOutputPolicy::Continuous).unwrap(),
            "\"continuous\""
        );
        assert_eq!(
            serde_json::from_str::<NativePlaybackOutputPolicy>("\"bit_perfect\"").unwrap(),
            NativePlaybackOutputPolicy::BitPerfect
        );
    }

    #[test]
    fn native_playback_events_use_stable_protocol_names() {
        assert_eq!(
            serde_json::to_string(&NativePlaybackEventKind::CurrentItemChange).unwrap(),
            "\"current_item_change\""
        );
        assert_eq!(
            serde_json::to_string(&NativePlaybackTrackSlot::Prepared).unwrap(),
            "\"prepared\""
        );
    }
}
