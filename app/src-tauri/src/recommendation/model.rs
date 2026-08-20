use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecommendationBehaviorEvent {
    pub event_id: String,
    pub occurred_at: String,
    pub track_id: String,
    #[serde(flatten)]
    pub behavior: RecommendationBehaviorKind,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum RecommendationBehaviorKind {
    Complete,
    PlayDuration { played_duration_millis: u64 },
    Skip,
    Replay,
    PlaylistAdd,
    PlaylistRemove,
    Like,
    Block,
    SearchClick,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppendRecommendationBehaviorResult {
    pub appended: bool,
    pub event_count: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecommendationBehaviorLog {
    pub events: Vec<RecommendationBehaviorEvent>,
}
