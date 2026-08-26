use super::model::{
    NativeCurrentTrackRequest, NativePlaybackAdvanceResult, NativePlaybackCapabilities,
    NativePlaybackObservation, NativePlaybackOutputPolicy, NativePlaybackSnapshot,
    NativePreparedTrackRequest,
};

pub fn capabilities() -> NativePlaybackCapabilities {
    NativePlaybackCapabilities {
        backend: "unavailable",
        available: false,
        default_output_policy: NativePlaybackOutputPolicy::Continuous,
        supported_output_policies: Vec::new(),
    }
}

macro_rules! unavailable {
    ($name:ident $(, $argument:ident: $type:ty)*) => {
        pub fn $name($($argument: $type),*) -> Result<NativePlaybackSnapshot, String> {
            $(let _ = $argument;)*
            Err("native playback is unavailable on this platform".to_owned())
        }
    };
}

unavailable!(load_current, request: NativeCurrentTrackRequest);
unavailable!(prepare_next, request: NativePreparedTrackRequest);
unavailable!(clear_prepared);
unavailable!(play);
unavailable!(pause);
unavailable!(seek, seconds: f64);
unavailable!(stop);
unavailable!(set_volume, volume: f32);
unavailable!(set_output_policy, policy: NativePlaybackOutputPolicy);
unavailable!(snapshot);

pub fn advance_to_prepared(autoplay: bool) -> Result<NativePlaybackAdvanceResult, String> {
    let _ = autoplay;
    Err("native playback is unavailable on this platform".to_owned())
}

pub fn observe() -> Result<NativePlaybackObservation, String> {
    Err("native playback is unavailable on this platform".to_owned())
}
