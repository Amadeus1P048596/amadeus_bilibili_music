use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

pub const SUPPORTED_SCHEMA_VERSION: u32 = 1;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SyncDirectoryAccessMode {
    ReadWrite,
    ReadOnly,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManifestDocument {
    pub schema_version: u32,
    pub dataset_id: String,
    pub current_snapshot: Option<SnapshotReference>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotReference {
    pub revision: u64,
    pub file_name: String,
    pub sha256: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotDocument {
    pub schema_version: u32,
    pub dataset_id: String,
    pub revision: u64,
    pub state: Value,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OperationRecord {
    pub schema_version: u32,
    pub operation_id: String,
    pub dataset_id: String,
    pub device_id: String,
    pub sequence: u64,
    pub observed_version_vector: BTreeMap<String, u64>,
    pub logical_time: u64,
    pub entity_type: String,
    pub entity_id: String,
    pub semantic_operation: String,
    pub payload: Value,
    pub occurred_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncDirectoryStatus {
    pub directory_path: String,
    pub schema_version: u32,
    pub dataset_id: String,
    pub snapshot_count: usize,
    pub operation_log_count: usize,
    pub operation_count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AtomicWriteResult {
    pub relative_path: String,
    pub sha256: String,
    pub bytes_written: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OperationLogResult {
    pub relative_path: String,
    pub operation_count: usize,
    pub appended: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProtocolFiles {
    pub directory_path: String,
    pub manifest: ManifestDocument,
    pub snapshots: Vec<SnapshotDocument>,
    pub operations: Vec<OperationRecord>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicLibraryOpenResult {
    pub status: SyncDirectoryStatus,
    pub protocol: ProtocolFiles,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecoverySnapshotReference {
    pub schema_version: u32,
    pub dataset_id: String,
    pub revision: u64,
    pub file_name: String,
    pub sha256: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncDirectoryRecoveryIssue {
    pub kind: String,
    pub relative_path: Option<String>,
    pub message: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncDirectoryRecoveryStatus {
    pub directory_path: String,
    pub access_mode: SyncDirectoryAccessMode,
    pub issue: Option<SyncDirectoryRecoveryIssue>,
    pub recovery_snapshots: Vec<RecoverySnapshotReference>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncDirectoryWatchRegistration {
    pub watch_id: String,
    pub dataset_id: String,
}
