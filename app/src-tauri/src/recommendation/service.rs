use std::fs::{self, File};
use std::io::{self, Write};
use std::path::Path;

use serde_json::Value;
use tempfile::NamedTempFile;

use super::error::RecommendationBehaviorError;
use super::model::{
    AppendRecommendationBehaviorResult, RecommendationBehaviorEvent, RecommendationBehaviorLog,
};

const BEHAVIOR_LOG_FILE: &str = "behavior-events.jsonl";
const MAX_JAVASCRIPT_SAFE_INTEGER: u64 = 9_007_199_254_740_991;

pub fn parse_behavior_event(
    value: Value,
) -> Result<RecommendationBehaviorEvent, RecommendationBehaviorError> {
    let object = value
        .as_object()
        .ok_or_else(|| RecommendationBehaviorError::InvalidEvent {
            field: "event",
            message: "must be an object".to_owned(),
        })?;
    let kind = object.get("kind").and_then(Value::as_str).ok_or_else(|| {
        RecommendationBehaviorError::InvalidEvent {
            field: "kind",
            message: "must be a supported string".to_owned(),
        }
    })?;
    let expected: &[&str] = if kind == "playDuration" {
        &[
            "eventId",
            "kind",
            "occurredAt",
            "playedDurationMillis",
            "trackId",
        ]
    } else {
        &["eventId", "kind", "occurredAt", "trackId"]
    };
    let has_exact_keys =
        object.len() == expected.len() && expected.iter().all(|field| object.contains_key(*field));
    if !has_exact_keys {
        return Err(RecommendationBehaviorError::InvalidEvent {
            field: "event",
            message: "contains missing or unsupported fields".to_owned(),
        });
    }

    let event: RecommendationBehaviorEvent =
        serde_json::from_value(value).map_err(|_| RecommendationBehaviorError::InvalidEvent {
            field: "event",
            message: "does not match a supported behavior event".to_owned(),
        })?;
    validate_event(&event)?;
    Ok(event)
}

pub fn append_behavior_event(
    root: &Path,
    event: RecommendationBehaviorEvent,
) -> Result<AppendRecommendationBehaviorResult, RecommendationBehaviorError> {
    validate_event(&event)?;
    let mut events = read_events(root)?;

    if let Some(previous) = events
        .iter()
        .find(|previous| previous.event_id == event.event_id)
    {
        if previous == &event {
            return Ok(AppendRecommendationBehaviorResult {
                appended: false,
                event_count: events.len(),
            });
        }
        return Err(RecommendationBehaviorError::EventConflict {
            event_id: event.event_id,
            message: "eventId already exists with different content".to_owned(),
        });
    }

    events.push(event);
    write_events_atomically(root, &events)?;
    Ok(AppendRecommendationBehaviorResult {
        appended: true,
        event_count: events.len(),
    })
}

pub fn read_behavior_events(
    root: &Path,
) -> Result<RecommendationBehaviorLog, RecommendationBehaviorError> {
    Ok(RecommendationBehaviorLog {
        events: read_events(root)?,
    })
}

fn read_events(
    root: &Path,
) -> Result<Vec<RecommendationBehaviorEvent>, RecommendationBehaviorError> {
    ensure_behavior_directory(root)?;
    let path = root.join(BEHAVIOR_LOG_FILE);
    if !path.exists() {
        return Ok(Vec::new());
    }
    reject_non_regular_file(&path)?;
    let bytes = fs::read(&path).map_err(|error| map_io("read_behavior_log", error))?;
    let text = String::from_utf8(bytes).map_err(|_| RecommendationBehaviorError::CorruptFile {
        relative_path: BEHAVIOR_LOG_FILE,
        line: None,
        message: "behavior log is not valid UTF-8".to_owned(),
    })?;
    let mut events = Vec::new();
    for (index, line) in text.lines().enumerate() {
        if line.trim().is_empty() {
            continue;
        }
        let value: Value =
            serde_json::from_str(line).map_err(|_| RecommendationBehaviorError::CorruptFile {
                relative_path: BEHAVIOR_LOG_FILE,
                line: Some(index + 1),
                message: "behavior log line is not a supported event".to_owned(),
            })?;
        let event = parse_behavior_event(value).map_err(|error| corrupt_event(index + 1, error))?;
        if events
            .iter()
            .any(|previous: &RecommendationBehaviorEvent| previous.event_id == event.event_id)
        {
            return Err(RecommendationBehaviorError::CorruptFile {
                relative_path: BEHAVIOR_LOG_FILE,
                line: Some(index + 1),
                message: "behavior log contains a duplicate eventId".to_owned(),
            });
        }
        events.push(event);
    }
    Ok(events)
}

fn validate_event(event: &RecommendationBehaviorEvent) -> Result<(), RecommendationBehaviorError> {
    validate_identifier(&event.event_id, "eventId")?;
    validate_identifier(&event.track_id, "trackId")?;
    validate_timestamp(&event.occurred_at)?;
    reject_sensitive_text(&event.event_id, "eventId")?;
    reject_sensitive_text(&event.track_id, "trackId")?;
    reject_sensitive_text(&event.occurred_at, "occurredAt")?;
    if matches!(
        &event.behavior,
        super::model::RecommendationBehaviorKind::PlayDuration {
            played_duration_millis
        } if *played_duration_millis > MAX_JAVASCRIPT_SAFE_INTEGER
    ) {
        return Err(RecommendationBehaviorError::InvalidEvent {
            field: "playedDurationMillis",
            message: "must be an unsigned JavaScript-safe integer".to_owned(),
        });
    }
    Ok(())
}

fn validate_identifier(
    value: &str,
    field: &'static str,
) -> Result<(), RecommendationBehaviorError> {
    if value.trim().is_empty() || value.len() > 512 {
        return Err(RecommendationBehaviorError::InvalidEvent {
            field,
            message: "must be non-empty and at most 512 bytes".to_owned(),
        });
    }
    Ok(())
}

fn validate_timestamp(value: &str) -> Result<(), RecommendationBehaviorError> {
    if value.len() > 128
        || !value.ends_with('Z')
        || chrono::DateTime::parse_from_rfc3339(value).is_err()
    {
        return Err(RecommendationBehaviorError::InvalidEvent {
            field: "occurredAt",
            message: "must be a UTC RFC3339 timestamp ending in Z".to_owned(),
        });
    }
    Ok(())
}

fn reject_sensitive_text(
    value: &str,
    field: &'static str,
) -> Result<(), RecommendationBehaviorError> {
    let normalized = value.to_ascii_lowercase();
    let category = if normalized.contains("sessdata=")
        || normalized.contains("bili_jct=")
        || normalized.contains("cookie=")
    {
        Some("credential")
    } else if normalized.contains("api_key=")
        || normalized.contains("apikey=")
        || normalized.contains("authorization=")
    {
        Some("api_key")
    } else if normalized.contains("http://") || normalized.contains("https://") {
        Some("temporary_url")
    } else {
        None
    };
    if let Some(category) = category {
        return Err(RecommendationBehaviorError::SensitiveDataRejected { field, category });
    }
    Ok(())
}

fn ensure_behavior_directory(root: &Path) -> Result<(), RecommendationBehaviorError> {
    fs::create_dir_all(root).map_err(|error| map_io("create_behavior_directory", error))?;
    let metadata =
        fs::symlink_metadata(root).map_err(|error| map_io("read_behavior_directory", error))?;
    if metadata.file_type().is_symlink() || !metadata.is_dir() {
        return Err(RecommendationBehaviorError::CorruptFile {
            relative_path: "recommendation",
            line: None,
            message: "recommendation data path is not a regular directory".to_owned(),
        });
    }
    Ok(())
}

fn reject_non_regular_file(path: &Path) -> Result<(), RecommendationBehaviorError> {
    let metadata =
        fs::symlink_metadata(path).map_err(|error| map_io("read_behavior_log", error))?;
    if metadata.file_type().is_symlink() || !metadata.is_file() {
        return Err(RecommendationBehaviorError::CorruptFile {
            relative_path: BEHAVIOR_LOG_FILE,
            line: None,
            message: "behavior log is not a regular file".to_owned(),
        });
    }
    Ok(())
}

fn write_events_atomically(
    root: &Path,
    events: &[RecommendationBehaviorEvent],
) -> Result<(), RecommendationBehaviorError> {
    ensure_behavior_directory(root)?;
    let target = root.join(BEHAVIOR_LOG_FILE);
    if target.exists() {
        reject_non_regular_file(&target)?;
    }
    let mut temporary = NamedTempFile::new_in(root)
        .map_err(|error| map_io("create_temporary_behavior_log", error))?;
    for event in events {
        serde_json::to_writer(&mut temporary, event).map_err(|_| {
            RecommendationBehaviorError::Internal {
                message: "failed to serialize recommendation behavior event".to_owned(),
            }
        })?;
        temporary
            .write_all(b"\n")
            .map_err(|error| map_io("write_temporary_behavior_log", error))?;
    }
    temporary
        .flush()
        .map_err(|error| map_io("flush_temporary_behavior_log", error))?;
    temporary
        .as_file()
        .sync_all()
        .map_err(|error| map_io("fsync_temporary_behavior_log", error))?;
    temporary
        .persist(&target)
        .map_err(|error| map_io("atomic_replace_behavior_log", error.error))?;
    sync_parent_directory(root)?;
    Ok(())
}

fn corrupt_event(line: usize, _error: RecommendationBehaviorError) -> RecommendationBehaviorError {
    RecommendationBehaviorError::CorruptFile {
        relative_path: BEHAVIOR_LOG_FILE,
        line: Some(line),
        message: "behavior log contains an invalid event".to_owned(),
    }
}

fn map_io(operation: &'static str, error: io::Error) -> RecommendationBehaviorError {
    if error.kind() == io::ErrorKind::PermissionDenied {
        RecommendationBehaviorError::PermissionDenied { operation }
    } else {
        RecommendationBehaviorError::Io {
            operation,
            message: error.to_string(),
        }
    }
}

#[cfg(unix)]
fn sync_parent_directory(parent: &Path) -> Result<(), RecommendationBehaviorError> {
    File::open(parent)
        .and_then(|directory| directory.sync_all())
        .map_err(|error| map_io("fsync_behavior_directory", error))
}

#[cfg(not(unix))]
fn sync_parent_directory(_parent: &Path) -> Result<(), RecommendationBehaviorError> {
    Ok(())
}

#[cfg(test)]
mod tests {
    #[cfg(unix)]
    use std::os::unix::fs::PermissionsExt;

    use tempfile::tempdir;

    use super::*;
    use crate::recommendation::model::RecommendationBehaviorKind;

    const FILE_CONTENT_MARKER: &str = "behavior-file-content-must-not-appear-in-errors";

    #[cfg(unix)]
    struct DirectoryModeGuard {
        path: std::path::PathBuf,
        original_mode: u32,
    }

    #[cfg(unix)]
    impl DirectoryModeGuard {
        fn make_read_only(path: &Path) -> Self {
            let original_mode = fs::metadata(path)
                .expect("read directory metadata")
                .permissions()
                .mode();
            fs::set_permissions(path, fs::Permissions::from_mode(original_mode & !0o222))
                .expect("make directory read-only");
            Self {
                path: path.to_owned(),
                original_mode,
            }
        }
    }

    #[cfg(unix)]
    impl Drop for DirectoryModeGuard {
        fn drop(&mut self) {
            fs::set_permissions(&self.path, fs::Permissions::from_mode(self.original_mode))
                .expect("restore directory permissions");
        }
    }

    fn event(event_id: &str, behavior: RecommendationBehaviorKind) -> RecommendationBehaviorEvent {
        RecommendationBehaviorEvent {
            event_id: event_id.to_owned(),
            occurred_at: "2026-08-11T08:00:00.000Z".to_owned(),
            track_id: "track-a".to_owned(),
            behavior,
        }
    }

    #[cfg(unix)]
    #[test]
    fn behavior_log_permission_failure_preserves_the_last_valid_file() {
        let directory = tempdir().expect("temp directory");
        let original = event("event-1", RecommendationBehaviorKind::Like);
        append_behavior_event(directory.path(), original.clone()).expect("append initial event");
        let log_path = directory.path().join(BEHAVIOR_LOG_FILE);
        let before_bytes = fs::read(&log_path).expect("read initial behavior log bytes");

        let permissions = DirectoryModeGuard::make_read_only(directory.path());
        let mut attempted = event("event-2", RecommendationBehaviorKind::Skip);
        attempted.track_id = FILE_CONTENT_MARKER.to_owned();
        let error = append_behavior_event(directory.path(), attempted).unwrap_err();
        assert!(matches!(
            error,
            RecommendationBehaviorError::PermissionDenied { .. }
        ));
        let serialized = serde_json::to_string(&error).expect("serialize behavior error");
        assert!(!serialized.contains(FILE_CONTENT_MARKER));
        drop(permissions);

        let restored = read_behavior_events(directory.path()).expect("read preserved log");
        assert_eq!(restored.events, vec![original]);
        assert_eq!(
            fs::read(&log_path).expect("read preserved behavior log bytes"),
            before_bytes
        );
    }

    #[test]
    fn persists_all_nine_signals_as_json_lines() {
        let directory = tempdir().expect("temp directory");
        let behaviors = [
            RecommendationBehaviorKind::Complete,
            RecommendationBehaviorKind::PlayDuration {
                played_duration_millis: 12_345,
            },
            RecommendationBehaviorKind::Skip,
            RecommendationBehaviorKind::Replay,
            RecommendationBehaviorKind::PlaylistAdd,
            RecommendationBehaviorKind::PlaylistRemove,
            RecommendationBehaviorKind::Like,
            RecommendationBehaviorKind::Block,
            RecommendationBehaviorKind::SearchClick,
        ];

        for (index, behavior) in behaviors.into_iter().enumerate() {
            append_behavior_event(directory.path(), event(&format!("event-{index}"), behavior))
                .expect("append behavior");
        }

        let log = read_behavior_events(directory.path()).expect("read behavior log");
        assert_eq!(log.events.len(), 9);
        assert!(matches!(
            &log.events[1].behavior,
            RecommendationBehaviorKind::PlayDuration {
                played_duration_millis: 12_345
            }
        ));
    }

    #[test]
    fn makes_an_identical_event_idempotent_and_rejects_conflicts() {
        let directory = tempdir().expect("temp directory");
        let original = event("event-1", RecommendationBehaviorKind::Like);
        let first =
            append_behavior_event(directory.path(), original.clone()).expect("first append");
        let duplicate =
            append_behavior_event(directory.path(), original).expect("idempotent append");

        assert!(first.appended);
        assert!(!duplicate.appended);
        assert!(matches!(
            append_behavior_event(
                directory.path(),
                event("event-1", RecommendationBehaviorKind::Block)
            ),
            Err(RecommendationBehaviorError::EventConflict { .. })
        ));
        assert_eq!(
            read_behavior_events(directory.path())
                .expect("read behavior log")
                .events
                .len(),
            1
        );
    }

    #[test]
    fn reports_a_corrupt_json_line_without_overwriting_it() {
        let directory = tempdir().expect("temp directory");
        fs::write(directory.path().join(BEHAVIOR_LOG_FILE), b"{broken}\n")
            .expect("write corrupt fixture");

        assert!(matches!(
            read_behavior_events(directory.path()),
            Err(RecommendationBehaviorError::CorruptFile { line: Some(1), .. })
        ));
        assert!(append_behavior_event(
            directory.path(),
            event("event-1", RecommendationBehaviorKind::Complete)
        )
        .is_err());
        assert_eq!(
            fs::read(directory.path().join(BEHAVIOR_LOG_FILE)).expect("read corrupt fixture"),
            b"{broken}\n"
        );
    }

    #[test]
    fn rejects_sensitive_values_before_writing() {
        let directory = tempdir().expect("temp directory");
        let sensitive_values = [
            "SESSDATA=must-not-cross",
            "bili_jct=must-not-cross",
            "cookie=must-not-cross",
            "api_key=must-not-cross",
            "apikey=must-not-cross",
            "authorization=must-not-cross",
            "https://temporary-audio.example/stream?token=must-not-cross",
        ];

        for (index, secret_value) in sensitive_values.into_iter().enumerate() {
            let mut sensitive = event(
                &format!("event-{index}"),
                RecommendationBehaviorKind::Complete,
            );
            sensitive.track_id = secret_value.to_owned();
            let error = append_behavior_event(directory.path(), sensitive).unwrap_err();
            assert!(matches!(
                error,
                RecommendationBehaviorError::SensitiveDataRejected { .. }
            ));
            let serialized = serde_json::to_string(&error).expect("serialize safe error");
            assert!(!serialized.contains(secret_value));
        }
        assert!(!directory.path().join(BEHAVIOR_LOG_FILE).exists());
    }

    #[test]
    fn rejects_extra_event_fields_at_the_command_and_disk_boundary() {
        for field in [
            "cookie",
            "apiKey",
            "authorization",
            "refreshToken",
            "qrCodeKey",
            "audioUrl",
            "baseUrl",
            "backupUrls",
        ] {
            let secret_value = format!("must-not-be-ignored-{field}");
            let mut value = serde_json::json!({
                "eventId": "event-1",
                "occurredAt": "2026-08-11T08:00:00.000Z",
                "trackId": "track-a",
                "kind": "complete"
            });
            value
                .as_object_mut()
                .expect("event object")
                .insert(field.to_owned(), Value::String(secret_value.clone()));
            let error = parse_behavior_event(value).unwrap_err();
            assert!(matches!(
                error,
                RecommendationBehaviorError::InvalidEvent { field: "event", .. }
            ));
            let serialized = serde_json::to_string(&error).expect("serialize safe error");
            assert!(!serialized.contains(&secret_value));
        }

        let directory = tempdir().expect("temp directory");
        fs::write(
            directory.path().join(BEHAVIOR_LOG_FILE),
            b"{\"eventId\":\"event-1\",\"occurredAt\":\"now\",\"trackId\":\"track-a\",\"kind\":\"complete\",\"extra\":true}\n",
        )
        .expect("write exact-field fixture");
        assert!(matches!(
            read_behavior_events(directory.path()),
            Err(RecommendationBehaviorError::CorruptFile { line: Some(1), .. })
        ));
    }

    #[test]
    fn requires_an_explicit_utc_rfc3339_timestamp() {
        let directory = tempdir().expect("temp directory");
        let mut invalid = event("event-1", RecommendationBehaviorKind::Complete);
        invalid.occurred_at = "now".to_owned();
        assert!(matches!(
            append_behavior_event(directory.path(), invalid),
            Err(RecommendationBehaviorError::InvalidEvent {
                field: "occurredAt",
                ..
            })
        ));

        let parsed = parse_behavior_event(serde_json::json!({
            "eventId": "event-2",
            "occurredAt": "2026-08-11T16:00:00+08:00",
            "trackId": "track-a",
            "kind": "complete"
        }));
        assert!(matches!(
            parsed,
            Err(RecommendationBehaviorError::InvalidEvent {
                field: "occurredAt",
                ..
            })
        ));
    }
}
