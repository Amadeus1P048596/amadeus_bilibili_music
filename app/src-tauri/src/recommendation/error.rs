use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum RecommendationBehaviorError {
    AppLocalDataUnavailable {
        message: String,
    },
    PermissionDenied {
        operation: &'static str,
    },
    Io {
        operation: &'static str,
        message: String,
    },
    CorruptFile {
        relative_path: &'static str,
        line: Option<usize>,
        message: String,
    },
    InvalidEvent {
        field: &'static str,
        message: String,
    },
    SensitiveDataRejected {
        field: &'static str,
        category: &'static str,
    },
    EventConflict {
        event_id: String,
        message: String,
    },
    Internal {
        message: String,
    },
}
