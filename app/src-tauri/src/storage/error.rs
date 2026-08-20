use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum StorageError {
    InvalidPath {
        message: String,
    },
    DangerousPath {
        message: String,
    },
    NotFound {
        path: String,
    },
    NotDirectory {
        path: String,
    },
    PermissionDenied {
        operation: &'static str,
        path: String,
    },
    Io {
        operation: &'static str,
        path: String,
        message: String,
    },
    CorruptFile {
        relative_path: String,
        line: Option<usize>,
        message: String,
    },
    SchemaIncompatible {
        relative_path: String,
        found: u64,
        supported: u32,
    },
    DatasetMismatch {
        expected: String,
        found: String,
    },
    InvalidIdentifier {
        field: &'static str,
        message: String,
    },
    SensitiveDataRejected {
        field_path: String,
        category: &'static str,
    },
    OperationConflict {
        operation_id: String,
        message: String,
    },
    SnapshotConflict {
        revision: u64,
        message: String,
    },
    InputBudgetExceeded {
        resource: &'static str,
        relative_path: String,
        limit: u64,
        actual: u64,
    },
    ReadOnlyRecoveryRequired {
        reason: &'static str,
        message: String,
    },
    #[cfg_attr(desktop, allow(dead_code))]
    WatchUnavailable,
    WatchFailed {
        operation: &'static str,
        message: String,
    },
    Internal {
        message: String,
    },
}
