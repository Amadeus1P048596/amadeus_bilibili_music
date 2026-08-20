use std::collections::BTreeSet;
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use serde::de::DeserializeOwned;
use serde::Serialize;
use serde_json::Value;
use sha2::{Digest, Sha256};
use tempfile::NamedTempFile;

use super::error::StorageError;
use super::model::{
    AtomicWriteResult, ManifestDocument, MusicLibraryOpenResult, OperationLogResult,
    OperationRecord, ProtocolFiles, RecoverySnapshotReference, SnapshotDocument, SnapshotReference,
    SyncDirectoryAccessMode, SyncDirectoryRecoveryIssue, SyncDirectoryRecoveryStatus,
    SyncDirectoryStatus, SUPPORTED_SCHEMA_VERSION,
};

const MANIFEST_FILE: &str = "manifest.json";
const SNAPSHOTS_DIRECTORY: &str = "snapshots";
const OPERATIONS_DIRECTORY: &str = "operations";
const MANIFEST_MAX_BYTES: u64 = 64 * 1024;
const PROTOCOL_FILE_MAX_BYTES: u64 = 32 * 1024 * 1024;
const MANAGED_FILES_MAX_BYTES: u64 = 128 * 1024 * 1024;
const JSONL_LINE_MAX_BYTES: u64 = 1024 * 1024;
const SUBDIRECTORY_SCAN_MAX_ENTRIES: usize = 4096;
const SNAPSHOT_BACKUP_COUNT: usize = 5;
const DEFAULT_MUSIC_LIBRARY_DIRECTORY: &str = "Amadeus Library";

pub fn default_music_library_directory(app_data: &Path) -> String {
    path_string(&app_data.join(DEFAULT_MUSIC_LIBRARY_DIRECTORY))
}

pub fn open_or_initialize_default_music_library(
    app_data: &Path,
    candidate_dataset_id: &str,
) -> Result<MusicLibraryOpenResult, StorageError> {
    validate_text_identifier(candidate_dataset_id, "datasetId")?;
    let directory_path = default_music_library_directory(app_data);
    let root = prepare_root(&directory_path, true)?;
    ensure_protocol_directory(&root, SNAPSHOTS_DIRECTORY, true)?;
    ensure_protocol_directory(&root, OPERATIONS_DIRECTORY, true)?;
    let manifest_path = root.join(MANIFEST_FILE);
    if !manifest_path.exists() {
        write_json_atomically(
            &manifest_path,
            &ManifestDocument {
                schema_version: SUPPORTED_SCHEMA_VERSION,
                dataset_id: candidate_dataset_id.to_owned(),
                current_snapshot: None,
            },
            MANIFEST_FILE,
        )?;
    }
    open_prepared_music_library(&root, None)
}

pub fn migrate_music_library_to_default(
    source_directory_path: &str,
    app_data: &Path,
    expected_dataset_id: &str,
) -> Result<MusicLibraryOpenResult, StorageError> {
    validate_text_identifier(expected_dataset_id, "datasetId")?;
    let source_root = prepare_protocol_root(source_directory_path)?;
    open_prepared_music_library(&source_root, Some(expected_dataset_id))?;

    fs::create_dir_all(app_data)
        .map_err(|error| map_io("create_application_data_directory", app_data, error))?;
    let destination = app_data.join(DEFAULT_MUSIC_LIBRARY_DIRECTORY);
    if destination.exists() {
        return open_music_library(&path_string(&destination), expected_dataset_id);
    }

    let staging = tempfile::Builder::new()
        .prefix(".amadeus-library-migration-")
        .tempdir_in(app_data)
        .map_err(|error| map_io("create_migration_directory", app_data, error))?;
    copy_protocol_tree(&source_root, staging.path())?;
    let staging_path = staging.keep();
    fs::rename(&staging_path, &destination)
        .map_err(|error| map_io("publish_migrated_library", &destination, error))?;
    open_music_library(&path_string(&destination), expected_dataset_id)
}

fn copy_protocol_tree(source: &Path, destination: &Path) -> Result<(), StorageError> {
    fs::copy(source.join(MANIFEST_FILE), destination.join(MANIFEST_FILE))
        .map_err(|error| map_io("copy_manifest", &source.join(MANIFEST_FILE), error))?;
    for (directory, extension) in [
        (SNAPSHOTS_DIRECTORY, "json"),
        (OPERATIONS_DIRECTORY, "jsonl"),
    ] {
        let source_directory = source.join(directory);
        let destination_directory = destination.join(directory);
        fs::create_dir_all(&destination_directory).map_err(|error| {
            map_io(
                "create_migration_protocol_directory",
                &destination_directory,
                error,
            )
        })?;
        for entry in fs::read_dir(&source_directory)
            .map_err(|error| map_io("scan_migration_source", &source_directory, error))?
        {
            let entry = entry
                .map_err(|error| map_io("read_migration_source_entry", &source_directory, error))?;
            let path = entry.path();
            let metadata = fs::symlink_metadata(&path)
                .map_err(|error| map_io("read_migration_source_metadata", &path, error))?;
            if !metadata.file_type().is_file()
                || path.extension().and_then(|value| value.to_str()) != Some(extension)
            {
                continue;
            }
            fs::copy(&path, destination_directory.join(entry.file_name()))
                .map_err(|error| map_io("copy_protocol_file", &path, error))?;
        }
    }
    Ok(())
}

pub fn initialize_music_library(
    directory_path: &str,
    dataset_id: &str,
) -> Result<MusicLibraryOpenResult, StorageError> {
    validate_text_identifier(dataset_id, "datasetId")?;
    let root = prepare_root(directory_path, true)?;
    ensure_protocol_directory(&root, SNAPSHOTS_DIRECTORY, true)?;
    ensure_protocol_directory(&root, OPERATIONS_DIRECTORY, true)?;
    let manifest_path = root.join(MANIFEST_FILE);
    if !manifest_path.exists() {
        write_json_atomically(
            &manifest_path,
            &ManifestDocument {
                schema_version: SUPPORTED_SCHEMA_VERSION,
                dataset_id: dataset_id.to_owned(),
                current_snapshot: None,
            },
            MANIFEST_FILE,
        )?;
    }
    open_prepared_music_library(&root, Some(dataset_id))
}

pub fn open_music_library(
    directory_path: &str,
    expected_dataset_id: &str,
) -> Result<MusicLibraryOpenResult, StorageError> {
    validate_text_identifier(expected_dataset_id, "datasetId")?;
    let root = prepare_protocol_root(directory_path)?;
    open_prepared_music_library(&root, Some(expected_dataset_id))
}

pub fn initialize_sync_directory(
    directory_path: &str,
    dataset_id: &str,
) -> Result<SyncDirectoryStatus, StorageError> {
    Ok(initialize_music_library(directory_path, dataset_id)?.status)
}

pub fn validate_sync_directory(directory_path: &str) -> Result<SyncDirectoryStatus, StorageError> {
    let root = prepare_root(directory_path, false)?;
    validate_sync_directory_path(&root)
}

pub fn write_manifest(
    directory_path: &str,
    manifest: ManifestDocument,
) -> Result<AtomicWriteResult, StorageError> {
    let root = prepare_protocol_root(directory_path)?;
    ensure_protocol_writable(&root)?;
    validate_manifest(&manifest, MANIFEST_FILE)?;
    let existing = read_manifest(&root)?;
    ensure_dataset(&existing.dataset_id, &manifest.dataset_id)?;
    if let Some(reference) = &manifest.current_snapshot {
        verify_snapshot_reference(&root, reference)?;
    }
    let bytes = serialize_json(&manifest, MANIFEST_FILE)?;
    enforce_serialized_file_budget(MANIFEST_FILE, &bytes)?;
    enforce_projected_managed_files_budget(
        &root,
        &root.join(MANIFEST_FILE),
        bytes.len() as u64,
        &[],
    )?;
    write_json_bytes_atomically(&root.join(MANIFEST_FILE), &bytes, MANIFEST_FILE)
}

pub fn write_snapshot(
    directory_path: &str,
    snapshot: SnapshotDocument,
) -> Result<AtomicWriteResult, StorageError> {
    let root = prepare_protocol_root(directory_path)?;
    ensure_protocol_writable(&root)?;
    validate_schema(snapshot.schema_version as u64, "snapshot")?;
    validate_text_identifier(&snapshot.dataset_id, "datasetId")?;
    reject_sensitive_value(&snapshot.state, "state")?;

    let manifest = read_manifest(&root)?;
    ensure_dataset(&manifest.dataset_id, &snapshot.dataset_id)?;
    let file_name = format!("snapshot-{}.json", snapshot.revision);
    let relative_path = format!("{SNAPSHOTS_DIRECTORY}/{file_name}");
    let snapshots = ensure_protocol_directory(&root, SNAPSHOTS_DIRECTORY, false)?;
    let target = snapshots.join(&file_name);
    ensure_subdirectory_entry_budget_after_create(&snapshots, &target)?;
    let bytes = serialize_json(&snapshot, &relative_path)?;
    enforce_serialized_file_budget(&relative_path, &bytes)?;
    let digest = sha256_hex(&bytes);

    if target.exists() {
        reject_symlink(&target, &relative_path)?;
        let existing = read_bytes_with_limit(
            &target,
            &relative_path,
            PROTOCOL_FILE_MAX_BYTES,
            "protocol_file_bytes",
        )?;
        if sha256_hex(&existing) != digest {
            return Err(StorageError::SnapshotConflict {
                revision: snapshot.revision,
                message: "snapshot revision already exists with different content".to_owned(),
            });
        }
    }

    let next_reference = SnapshotReference {
        revision: snapshot.revision,
        file_name,
        sha256: digest.clone(),
    };
    let prune_paths = snapshot_prune_paths(&root, &next_reference)?;
    let mut next_manifest = manifest;
    next_manifest.current_snapshot = Some(next_reference);
    let manifest_bytes = serialize_json(&next_manifest, MANIFEST_FILE)?;
    enforce_serialized_file_budget(MANIFEST_FILE, &manifest_bytes)?;
    enforce_projected_snapshot_publication_budget(
        &root,
        &target,
        bytes.len() as u64,
        manifest_bytes.len() as u64,
        &prune_paths,
    )?;

    if !target.exists() {
        atomic_write(&target, &bytes, &relative_path)?;
    }
    write_json_bytes_atomically(&root.join(MANIFEST_FILE), &manifest_bytes, MANIFEST_FILE)?;
    remove_pruned_snapshots(&prune_paths)?;
    Ok(AtomicWriteResult {
        relative_path,
        sha256: digest,
        bytes_written: bytes.len(),
    })
}

pub fn append_operation(
    directory_path: &str,
    operation: OperationRecord,
) -> Result<OperationLogResult, StorageError> {
    let root = prepare_protocol_root(directory_path)?;
    ensure_protocol_writable(&root)?;
    let manifest = read_manifest(&root)?;
    validate_operation(&operation, &manifest.dataset_id)?;

    let operations_directory = ensure_protocol_directory(&root, OPERATIONS_DIRECTORY, false)?;
    let file_name = format!("{}.jsonl", operation.device_id);
    let relative_path = format!("{OPERATIONS_DIRECTORY}/{file_name}");
    let target = operations_directory.join(&file_name);
    ensure_subdirectory_entry_budget_after_create(&operations_directory, &target)?;
    let mut existing = if target.exists() {
        read_operation_log(
            &target,
            &relative_path,
            &operation.device_id,
            &manifest.dataset_id,
        )?
    } else {
        Vec::new()
    };

    if let Some(previous) = existing
        .iter()
        .find(|previous| previous.operation_id == operation.operation_id)
    {
        if previous == &operation {
            return Ok(OperationLogResult {
                relative_path,
                operation_count: existing.len(),
                appended: false,
            });
        }
        return Err(StorageError::OperationConflict {
            operation_id: operation.operation_id,
            message: "operation id already exists with different content".to_owned(),
        });
    }

    if let Some(last) = existing.iter().max_by_key(|record| record.sequence) {
        if operation.sequence <= last.sequence {
            return Err(StorageError::OperationConflict {
                operation_id: operation.operation_id,
                message: "device sequence must increase monotonically".to_owned(),
            });
        }
    }
    if let Some(last) = existing.iter().max_by_key(|record| record.logical_time) {
        if operation.logical_time <= last.logical_time {
            return Err(StorageError::OperationConflict {
                operation_id: operation.operation_id,
                message: "device logical time must increase monotonically".to_owned(),
            });
        }
    }

    existing.push(operation);
    let bytes = serialize_json_lines(&existing, &relative_path)?;
    enforce_serialized_file_budget(&relative_path, &bytes)?;
    enforce_projected_managed_files_budget(&root, &target, bytes.len() as u64, &[])?;
    atomic_write(&target, &bytes, &relative_path)?;
    Ok(OperationLogResult {
        relative_path,
        operation_count: existing.len(),
        appended: true,
    })
}

pub fn read_protocol_files(directory_path: &str) -> Result<ProtocolFiles, StorageError> {
    let root = prepare_protocol_root(directory_path)?;
    read_protocol_files_from_root(&root)
}

fn read_protocol_files_from_root(root: &Path) -> Result<ProtocolFiles, StorageError> {
    enforce_managed_files_input_budget(&root)?;
    let manifest = read_manifest(&root)?;
    let snapshots = read_snapshots(&root, &manifest)?;
    let operations = read_operations(&root, &manifest.dataset_id)?;
    Ok(ProtocolFiles {
        directory_path: path_string(&root),
        manifest,
        snapshots,
        operations,
    })
}

fn open_prepared_music_library(
    root: &Path,
    expected_dataset_id: Option<&str>,
) -> Result<MusicLibraryOpenResult, StorageError> {
    let protocol = read_protocol_files_from_root(root)?;
    if let Some(expected_dataset_id) = expected_dataset_id {
        ensure_dataset(expected_dataset_id, &protocol.manifest.dataset_id)?;
    }
    let status = sync_directory_status_from_protocol(root, &protocol)?;
    Ok(MusicLibraryOpenResult { status, protocol })
}

pub fn inspect_sync_directory_recovery(
    directory_path: &str,
) -> Result<SyncDirectoryRecoveryStatus, StorageError> {
    let root = prepare_protocol_root(directory_path)?;
    match validate_sync_directory_path(&root) {
        Ok(_) => Ok(SyncDirectoryRecoveryStatus {
            directory_path: path_string(&root),
            access_mode: SyncDirectoryAccessMode::ReadWrite,
            issue: None,
            recovery_snapshots: scan_valid_recovery_snapshots(&root)?,
        }),
        Err(error) if is_read_only_recovery_error(&error) => {
            let (issue, recovery_snapshots) = match scan_valid_recovery_snapshots(&root) {
                Ok(candidates) => (recovery_issue(&error), candidates),
                Err(scan_error) if is_read_only_recovery_error(&scan_error) => {
                    (recovery_issue(&scan_error), Vec::new())
                }
                Err(scan_error) => return Err(scan_error),
            };
            Ok(SyncDirectoryRecoveryStatus {
                directory_path: path_string(&root),
                access_mode: SyncDirectoryAccessMode::ReadOnly,
                issue: Some(issue),
                recovery_snapshots,
            })
        }
        Err(error) => Err(error),
    }
}

pub fn restore_selected_snapshot(
    directory_path: &str,
    selected: RecoverySnapshotReference,
) -> Result<SyncDirectoryRecoveryStatus, StorageError> {
    let root = prepare_protocol_root(directory_path)?;
    validate_schema(selected.schema_version as u64, "recoverySnapshot")?;
    validate_text_identifier(&selected.dataset_id, "datasetId")?;
    let expected_file_name = format!("snapshot-{}.json", selected.revision);
    if selected.file_name != expected_file_name || !is_safe_file_name(&selected.file_name) {
        return Err(StorageError::InvalidIdentifier {
            field: "fileName",
            message: "recovery snapshot fileName must match its revision".to_owned(),
        });
    }
    let relative_path = format!("{SNAPSHOTS_DIRECTORY}/{}", selected.file_name);
    let path = root.join(SNAPSHOTS_DIRECTORY).join(&selected.file_name);
    reject_symlink(&path, &relative_path)?;
    let bytes = read_bytes_with_limit(
        &path,
        &relative_path,
        PROTOCOL_FILE_MAX_BYTES,
        "protocol_file_bytes",
    )?;
    let snapshot: SnapshotDocument = parse_versioned_json(&bytes, &relative_path)?;
    if snapshot.schema_version != selected.schema_version
        || snapshot.dataset_id != selected.dataset_id
        || snapshot.revision != selected.revision
        || sha256_hex(&bytes) != selected.sha256.to_ascii_lowercase()
    {
        return Err(StorageError::CorruptFile {
            relative_path,
            line: None,
            message: "selected recovery snapshot no longer matches the inspected candidate"
                .to_owned(),
        });
    }
    reject_persisted_sensitive_value(&snapshot.state, "state")?;

    let manifest = ManifestDocument {
        schema_version: selected.schema_version,
        dataset_id: selected.dataset_id,
        current_snapshot: Some(SnapshotReference {
            revision: selected.revision,
            file_name: selected.file_name,
            sha256: selected.sha256.to_ascii_lowercase(),
        }),
    };
    let manifest_bytes = serialize_json(&manifest, MANIFEST_FILE)?;
    enforce_serialized_file_budget(MANIFEST_FILE, &manifest_bytes)?;
    enforce_projected_managed_files_budget(
        &root,
        &root.join(MANIFEST_FILE),
        manifest_bytes.len() as u64,
        &[],
    )?;
    write_json_bytes_atomically(&root.join(MANIFEST_FILE), &manifest_bytes, MANIFEST_FILE)?;
    inspect_sync_directory_recovery(directory_path)
}

fn validate_sync_directory_path(root: &Path) -> Result<SyncDirectoryStatus, StorageError> {
    ensure_protocol_directory(root, SNAPSHOTS_DIRECTORY, false)?;
    ensure_protocol_directory(root, OPERATIONS_DIRECTORY, false)?;
    let protocol = read_protocol_files_from_root(root)?;
    sync_directory_status_from_protocol(root, &protocol)
}

fn sync_directory_status_from_protocol(
    root: &Path,
    protocol: &ProtocolFiles,
) -> Result<SyncDirectoryStatus, StorageError> {
    let operation_log_count = count_operation_logs(root)?;
    Ok(SyncDirectoryStatus {
        directory_path: path_string(root),
        schema_version: protocol.manifest.schema_version,
        dataset_id: protocol.manifest.dataset_id.clone(),
        snapshot_count: protocol.snapshots.len(),
        operation_log_count,
        operation_count: protocol.operations.len(),
    })
}

pub fn prepare_sync_directory_watch(
    directory_path: &str,
) -> Result<(String, String), StorageError> {
    let root = prepare_protocol_root(directory_path)?;
    let manifest = read_manifest(&root)?;
    Ok((path_string(&root), manifest.dataset_id))
}

fn prepare_protocol_root(directory_path: &str) -> Result<PathBuf, StorageError> {
    let root = prepare_root(directory_path, false)?;
    ensure_protocol_directory(&root, SNAPSHOTS_DIRECTORY, false)?;
    ensure_protocol_directory(&root, OPERATIONS_DIRECTORY, false)?;
    Ok(root)
}

fn ensure_protocol_writable(root: &Path) -> Result<(), StorageError> {
    validate_sync_directory_path(root)
        .map(|_| ())
        .map_err(|error| {
            if is_read_only_recovery_error(&error) {
                StorageError::ReadOnlyRecoveryRequired {
                    reason: recovery_error_kind(&error),
                    message: "sync directory requires explicit user recovery before writes"
                        .to_owned(),
                }
            } else {
                error
            }
        })
}

fn is_read_only_recovery_error(error: &StorageError) -> bool {
    matches!(
        error,
        StorageError::NotFound { .. }
            | StorageError::CorruptFile { .. }
            | StorageError::SchemaIncompatible { .. }
            | StorageError::DatasetMismatch { .. }
            | StorageError::SensitiveDataRejected { .. }
            | StorageError::InputBudgetExceeded { .. }
    )
}

fn recovery_error_kind(error: &StorageError) -> &'static str {
    match error {
        StorageError::NotFound { .. } => "missing_protocol_file",
        StorageError::CorruptFile { .. } => "corrupt_protocol_file",
        StorageError::SchemaIncompatible { .. } => "schema_incompatible",
        StorageError::DatasetMismatch { .. } => "dataset_mismatch",
        StorageError::SensitiveDataRejected { .. } => "sensitive_data_rejected",
        StorageError::InputBudgetExceeded { .. } => "input_budget_exceeded",
        _ => "storage_error",
    }
}

fn recovery_issue(error: &StorageError) -> SyncDirectoryRecoveryIssue {
    let relative_path = match error {
        StorageError::CorruptFile { relative_path, .. }
        | StorageError::SchemaIncompatible { relative_path, .. }
        | StorageError::InputBudgetExceeded { relative_path, .. } => Some(relative_path.clone()),
        _ => None,
    };
    SyncDirectoryRecoveryIssue {
        kind: recovery_error_kind(error).to_owned(),
        relative_path,
        message: "sync directory is read-only until the user selects a valid recovery snapshot"
            .to_owned(),
    }
}

fn scan_valid_recovery_snapshots(
    root: &Path,
) -> Result<Vec<RecoverySnapshotReference>, StorageError> {
    let total = managed_protocol_files_for_projection(root)?
        .into_iter()
        .try_fold(0u64, |total, (_, _, size)| total.checked_add(size))
        .ok_or_else(|| StorageError::InputBudgetExceeded {
            resource: "managed_file_bytes",
            relative_path: ".".to_owned(),
            limit: MANAGED_FILES_MAX_BYTES,
            actual: MANAGED_FILES_MAX_BYTES + 1,
        })?;
    check_managed_files_budget(total)?;
    let directory = ensure_protocol_directory(root, SNAPSHOTS_DIRECTORY, false)?;
    let mut candidates = Vec::new();
    for path in protocol_files_with_extension(&directory, "json")? {
        let file_name = file_name(&path)?;
        let Some(revision_text) = file_name
            .strip_prefix("snapshot-")
            .and_then(|value| value.strip_suffix(".json"))
        else {
            continue;
        };
        let Ok(file_revision) = revision_text.parse::<u64>() else {
            continue;
        };
        let relative_path = format!("{SNAPSHOTS_DIRECTORY}/{file_name}");
        let Ok(bytes) = read_bytes_with_limit(
            &path,
            &relative_path,
            PROTOCOL_FILE_MAX_BYTES,
            "protocol_file_bytes",
        ) else {
            continue;
        };
        let Ok(snapshot) = parse_versioned_json::<SnapshotDocument>(&bytes, &relative_path) else {
            continue;
        };
        if snapshot.revision != file_revision
            || validate_text_identifier(&snapshot.dataset_id, "datasetId").is_err()
            || reject_persisted_sensitive_value(&snapshot.state, "state").is_err()
        {
            continue;
        }
        candidates.push(RecoverySnapshotReference {
            schema_version: snapshot.schema_version,
            dataset_id: snapshot.dataset_id,
            revision: snapshot.revision,
            file_name,
            sha256: sha256_hex(&bytes),
        });
    }
    candidates.sort_by(|left, right| right.revision.cmp(&left.revision));
    candidates.truncate(SNAPSHOT_BACKUP_COUNT + 1);
    Ok(candidates)
}

fn prepare_root(directory_path: &str, create: bool) -> Result<PathBuf, StorageError> {
    let directory_path = directory_path.trim();
    if directory_path.is_empty() {
        return Err(StorageError::InvalidPath {
            message: "directoryPath must not be empty".to_owned(),
        });
    }
    let requested = PathBuf::from(directory_path);
    if !requested.is_absolute() {
        return Err(StorageError::InvalidPath {
            message: "directoryPath must be an explicit absolute path".to_owned(),
        });
    }
    reject_broad_target(&requested)?;
    if create {
        fs::create_dir_all(&requested)
            .map_err(|error| map_io("create_directory", &requested, error))?;
    }
    if !requested.exists() {
        return Err(StorageError::NotFound {
            path: path_string(&requested),
        });
    }
    let metadata =
        fs::metadata(&requested).map_err(|error| map_io("read_metadata", &requested, error))?;
    if !metadata.is_dir() {
        return Err(StorageError::NotDirectory {
            path: path_string(&requested),
        });
    }
    let canonical =
        fs::canonicalize(&requested).map_err(|error| map_io("canonicalize", &requested, error))?;
    reject_broad_target(&canonical)?;
    Ok(canonical)
}

fn reject_broad_target(path: &Path) -> Result<(), StorageError> {
    if path.parent().is_none() {
        return Err(StorageError::DangerousPath {
            message: "filesystem roots cannot be used as a sync directory".to_owned(),
        });
    }
    if let Some(home) = dirs::home_dir() {
        let comparable_home = fs::canonicalize(&home).unwrap_or(home);
        if path == comparable_home {
            return Err(StorageError::DangerousPath {
                message: "the user home directory cannot be used as a sync directory".to_owned(),
            });
        }
    }
    Ok(())
}

fn ensure_protocol_directory(
    root: &Path,
    name: &'static str,
    create: bool,
) -> Result<PathBuf, StorageError> {
    let path = root.join(name);
    if create {
        fs::create_dir_all(&path).map_err(|error| map_io("create_directory", &path, error))?;
    }
    if !path.exists() {
        return Err(StorageError::NotFound {
            path: path_string(&path),
        });
    }
    let metadata = fs::metadata(&path).map_err(|error| map_io("read_metadata", &path, error))?;
    if !metadata.is_dir() {
        return Err(StorageError::NotDirectory {
            path: path_string(&path),
        });
    }
    let canonical =
        fs::canonicalize(&path).map_err(|error| map_io("canonicalize", &path, error))?;
    if !canonical.starts_with(root) || canonical == root {
        return Err(StorageError::DangerousPath {
            message: format!(
                "protocol directory {name} resolves outside the selected sync directory"
            ),
        });
    }
    Ok(canonical)
}

fn read_manifest(root: &Path) -> Result<ManifestDocument, StorageError> {
    let path = root.join(MANIFEST_FILE);
    reject_symlink(&path, MANIFEST_FILE)?;
    let bytes = read_bytes_with_limit(&path, MANIFEST_FILE, MANIFEST_MAX_BYTES, "manifest_bytes")?;
    let manifest: ManifestDocument = parse_versioned_json(&bytes, MANIFEST_FILE)?;
    validate_manifest(&manifest, MANIFEST_FILE)?;
    Ok(manifest)
}

fn validate_manifest(manifest: &ManifestDocument, relative_path: &str) -> Result<(), StorageError> {
    validate_schema(manifest.schema_version as u64, relative_path)?;
    validate_text_identifier(&manifest.dataset_id, "datasetId")?;
    if let Some(reference) = &manifest.current_snapshot {
        let expected = format!("snapshot-{}.json", reference.revision);
        if reference.file_name != expected || !is_safe_file_name(&reference.file_name) {
            return Err(StorageError::CorruptFile {
                relative_path: relative_path.to_owned(),
                line: None,
                message: "currentSnapshot fileName does not match its revision".to_owned(),
            });
        }
        if reference.sha256.len() != 64
            || !reference
                .sha256
                .chars()
                .all(|character| character.is_ascii_hexdigit())
        {
            return Err(StorageError::CorruptFile {
                relative_path: relative_path.to_owned(),
                line: None,
                message: "currentSnapshot sha256 is invalid".to_owned(),
            });
        }
    }
    Ok(())
}

fn read_snapshots(
    root: &Path,
    manifest: &ManifestDocument,
) -> Result<Vec<SnapshotDocument>, StorageError> {
    let directory = ensure_protocol_directory(root, SNAPSHOTS_DIRECTORY, false)?;
    let mut entries = protocol_files_with_extension(&directory, "json")?;
    entries.sort();
    let mut snapshots = Vec::new();
    for path in entries {
        let file_name = file_name(&path)?;
        if !file_name.starts_with("snapshot-") {
            continue;
        }
        let relative = format!("{SNAPSHOTS_DIRECTORY}/{file_name}");
        reject_symlink(&path, &relative)?;
        let bytes = read_bytes_with_limit(
            &path,
            &relative,
            PROTOCOL_FILE_MAX_BYTES,
            "protocol_file_bytes",
        )?;
        let snapshot: SnapshotDocument = parse_versioned_json(&bytes, &relative)?;
        ensure_persisted_dataset(&manifest.dataset_id, &snapshot.dataset_id, &relative, None)?;
        reject_persisted_sensitive_value(&snapshot.state, "state")?;
        let expected = format!("snapshot-{}.json", snapshot.revision);
        if file_name != expected {
            return Err(StorageError::CorruptFile {
                relative_path: relative,
                line: None,
                message: "snapshot file name does not match revision".to_owned(),
            });
        }
        snapshots.push(snapshot);
    }
    if let Some(reference) = &manifest.current_snapshot {
        verify_snapshot_reference(root, reference)?;
    }
    Ok(snapshots)
}

fn verify_snapshot_reference(
    root: &Path,
    reference: &SnapshotReference,
) -> Result<(), StorageError> {
    let relative = format!("{SNAPSHOTS_DIRECTORY}/{}", reference.file_name);
    if !is_safe_file_name(&reference.file_name) {
        return Err(StorageError::CorruptFile {
            relative_path: MANIFEST_FILE.to_owned(),
            line: None,
            message: "snapshot reference contains an unsafe file name".to_owned(),
        });
    }
    let path = root.join(SNAPSHOTS_DIRECTORY).join(&reference.file_name);
    reject_symlink(&path, &relative)?;
    let bytes = read_bytes_with_limit(
        &path,
        &relative,
        PROTOCOL_FILE_MAX_BYTES,
        "protocol_file_bytes",
    )?;
    let actual = sha256_hex(&bytes);
    if actual != reference.sha256.to_ascii_lowercase() {
        return Err(StorageError::CorruptFile {
            relative_path: relative,
            line: None,
            message: "snapshot sha256 does not match manifest".to_owned(),
        });
    }
    Ok(())
}

fn read_operations(root: &Path, dataset_id: &str) -> Result<Vec<OperationRecord>, StorageError> {
    let directory = ensure_protocol_directory(root, OPERATIONS_DIRECTORY, false)?;
    let mut entries = protocol_files_with_extension(&directory, "jsonl")?;
    entries.sort();
    let mut operations = Vec::new();
    for path in entries {
        let file_name = file_name(&path)?;
        let device_id = file_name.trim_end_matches(".jsonl");
        let relative = format!("{OPERATIONS_DIRECTORY}/{file_name}");
        validate_device_id(device_id).map_err(|_| StorageError::CorruptFile {
            relative_path: relative.clone(),
            line: None,
            message: "operation log file name is not a valid deviceId".to_owned(),
        })?;
        operations.extend(read_operation_log(&path, &relative, device_id, dataset_id)?);
    }
    Ok(operations)
}

fn read_operation_log(
    path: &Path,
    relative_path: &str,
    device_id: &str,
    dataset_id: &str,
) -> Result<Vec<OperationRecord>, StorageError> {
    reject_symlink(path, relative_path)?;
    let text = String::from_utf8(read_bytes_with_limit(
        path,
        relative_path,
        PROTOCOL_FILE_MAX_BYTES,
        "protocol_file_bytes",
    )?)
    .map_err(|_| StorageError::CorruptFile {
        relative_path: relative_path.to_owned(),
        line: None,
        message: "operation log is not valid UTF-8".to_owned(),
    })?;
    let mut records = Vec::new();
    for (index, line) in text.lines().enumerate() {
        if line.trim().is_empty() {
            continue;
        }
        enforce_jsonl_line_budget(relative_path, index + 1, line.as_bytes().len() as u64)?;
        let record: OperationRecord = parse_versioned_json_line(line, relative_path, index + 1)?;
        if record.device_id != device_id {
            return Err(StorageError::CorruptFile {
                relative_path: relative_path.to_owned(),
                line: Some(index + 1),
                message: "operation deviceId does not match log file name".to_owned(),
            });
        }
        validate_persisted_operation(&record, dataset_id, relative_path, index + 1)?;
        records.push(record);
    }
    Ok(records)
}

fn validate_operation(operation: &OperationRecord, dataset_id: &str) -> Result<(), StorageError> {
    validate_operation_identity(operation)?;
    ensure_dataset(dataset_id, &operation.dataset_id)?;
    reject_sensitive_value(&operation.payload, "payload")
}

fn validate_persisted_operation(
    operation: &OperationRecord,
    dataset_id: &str,
    relative_path: &str,
    line: usize,
) -> Result<(), StorageError> {
    validate_operation_identity(operation)?;
    ensure_persisted_dataset(dataset_id, &operation.dataset_id, relative_path, Some(line))?;
    reject_persisted_sensitive_value(&operation.payload, "payload")
}

fn validate_operation_identity(operation: &OperationRecord) -> Result<(), StorageError> {
    validate_schema(operation.schema_version as u64, "operation")?;
    validate_text_identifier(&operation.operation_id, "operationId")?;
    validate_text_identifier(&operation.dataset_id, "datasetId")?;
    validate_device_id(&operation.device_id)?;
    validate_text_identifier(&operation.entity_type, "entityType")?;
    validate_text_identifier(&operation.entity_id, "entityId")?;
    validate_text_identifier(&operation.semantic_operation, "semanticOperation")?;
    for observed_device_id in operation.observed_version_vector.keys() {
        validate_device_id(observed_device_id)?;
    }
    Ok(())
}

fn validate_schema(found: u64, relative_path: &str) -> Result<(), StorageError> {
    if found != SUPPORTED_SCHEMA_VERSION as u64 {
        return Err(StorageError::SchemaIncompatible {
            relative_path: relative_path.to_owned(),
            found,
            supported: SUPPORTED_SCHEMA_VERSION,
        });
    }
    Ok(())
}

fn validate_text_identifier(value: &str, field: &'static str) -> Result<(), StorageError> {
    if value.trim().is_empty() || value.len() > 512 || value.chars().any(char::is_control) {
        return Err(StorageError::InvalidIdentifier {
            field,
            message:
                "identifier must be non-empty, at most 512 bytes, and contain no control characters"
                    .to_owned(),
        });
    }
    Ok(())
}

fn validate_device_id(value: &str) -> Result<(), StorageError> {
    if value.is_empty()
        || value.len() > 128
        || !value.chars().all(|character| {
            character.is_ascii_alphanumeric() || matches!(character, '-' | '_' | '.')
        })
    {
        return Err(StorageError::InvalidIdentifier {
            field: "deviceId",
            message: "deviceId must use 1-128 ASCII letters, digits, dot, dash, or underscore"
                .to_owned(),
        });
    }
    Ok(())
}

fn ensure_dataset(expected: &str, found: &str) -> Result<(), StorageError> {
    if expected != found {
        return Err(StorageError::DatasetMismatch {
            expected: expected.to_owned(),
            found: found.to_owned(),
        });
    }
    Ok(())
}

fn ensure_persisted_dataset(
    expected: &str,
    found: &str,
    relative_path: &str,
    line: Option<usize>,
) -> Result<(), StorageError> {
    if expected != found {
        return Err(StorageError::CorruptFile {
            relative_path: relative_path.to_owned(),
            line,
            message: "datasetId does not match the protocol manifest".to_owned(),
        });
    }
    Ok(())
}

fn reject_sensitive_value(value: &Value, root: &str) -> Result<(), StorageError> {
    inspect_sensitive(value, &mut vec![root.to_owned()])
}

fn reject_persisted_sensitive_value(value: &Value, root: &'static str) -> Result<(), StorageError> {
    reject_sensitive_value(value, root).map_err(|error| match error {
        StorageError::SensitiveDataRejected { category, .. } => {
            StorageError::SensitiveDataRejected {
                field_path: root.to_owned(),
                category,
            }
        }
        other => other,
    })
}

fn inspect_sensitive(value: &Value, path: &mut Vec<String>) -> Result<(), StorageError> {
    match value {
        Value::Object(map) => {
            for (key, child) in map {
                path.push(key.clone());
                let normalized = normalize_key(key);
                if is_secret_key(&normalized) {
                    return Err(StorageError::SensitiveDataRejected {
                        field_path: path.join("."),
                        category: "credential",
                    });
                }
                if is_temporary_media_url_key(&normalized, path) {
                    return Err(StorageError::SensitiveDataRejected {
                        field_path: path.join("."),
                        category: "temporary_audio_url",
                    });
                }
                inspect_sensitive(child, path)?;
                path.pop();
            }
        }
        Value::Array(values) => {
            for (index, child) in values.iter().enumerate() {
                path.push(index.to_string());
                inspect_sensitive(child, path)?;
                path.pop();
            }
        }
        Value::String(text) => {
            let lowercase = text.to_ascii_lowercase();
            if lowercase.contains("sessdata=") || lowercase.contains("bili_jct=") {
                return Err(StorageError::SensitiveDataRejected {
                    field_path: path.join("."),
                    category: "credential",
                });
            }
        }
        _ => {}
    }
    Ok(())
}

fn normalize_key(key: &str) -> String {
    key.chars()
        .filter(|character| character.is_ascii_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

fn is_secret_key(key: &str) -> bool {
    matches!(
        key,
        "cookie"
            | "cookies"
            | "cookieheader"
            | "sessdata"
            | "bilijct"
            | "apikey"
            | "llmapikey"
            | "authorization"
            | "accesstoken"
            | "refreshtoken"
            | "qrcodekey"
            | "token"
            | "clientsecret"
            | "password"
            | "secret"
    )
}

fn is_temporary_media_url_key(key: &str, path: &[String]) -> bool {
    if matches!(
        key,
        "playbackurl" | "audiourl" | "streamurl" | "baseurl" | "backupurl" | "backupurls"
    ) {
        return true;
    }
    key == "url"
        && path.iter().any(|segment| {
            let segment = normalize_key(segment);
            matches!(
                segment.as_str(),
                "audio" | "playback" | "stream" | "streams" | "dash"
            )
        })
}

fn write_json_atomically<T: Serialize>(
    path: &Path,
    value: &T,
    relative_path: &str,
) -> Result<AtomicWriteResult, StorageError> {
    let bytes = serialize_json(value, relative_path)?;
    enforce_serialized_file_budget(relative_path, &bytes)?;
    write_json_bytes_atomically(path, &bytes, relative_path)
}

fn write_json_bytes_atomically(
    path: &Path,
    bytes: &[u8],
    relative_path: &str,
) -> Result<AtomicWriteResult, StorageError> {
    let digest = sha256_hex(bytes);
    atomic_write(path, bytes, relative_path)?;
    Ok(AtomicWriteResult {
        relative_path: relative_path.to_owned(),
        sha256: digest,
        bytes_written: bytes.len(),
    })
}

fn serialize_json<T: Serialize>(value: &T, relative_path: &str) -> Result<Vec<u8>, StorageError> {
    let mut bytes = serde_json::to_vec_pretty(value).map_err(|_| StorageError::Internal {
        message: format!("failed to serialize {relative_path}"),
    })?;
    bytes.push(b'\n');
    Ok(bytes)
}

fn serialize_json_lines(
    values: &[OperationRecord],
    relative_path: &str,
) -> Result<Vec<u8>, StorageError> {
    let mut output = Vec::new();
    for (index, value) in values.iter().enumerate() {
        let start = output.len();
        serde_json::to_writer(&mut output, value).map_err(|_| StorageError::Internal {
            message: format!("failed to serialize {relative_path}"),
        })?;
        enforce_jsonl_line_budget(relative_path, index + 1, (output.len() - start) as u64)?;
        output.push(b'\n');
    }
    Ok(output)
}

fn enforce_serialized_file_budget(relative_path: &str, bytes: &[u8]) -> Result<(), StorageError> {
    let (resource, limit) = if relative_path == MANIFEST_FILE {
        ("manifest_bytes", MANIFEST_MAX_BYTES)
    } else {
        ("protocol_file_bytes", PROTOCOL_FILE_MAX_BYTES)
    };
    check_input_budget(resource, relative_path, limit, bytes.len() as u64)
}

fn enforce_jsonl_line_budget(
    relative_path: &str,
    line: usize,
    actual: u64,
) -> Result<(), StorageError> {
    if actual <= JSONL_LINE_MAX_BYTES {
        return Ok(());
    }
    Err(StorageError::InputBudgetExceeded {
        resource: "jsonl_line_bytes",
        relative_path: format!("{relative_path}:{line}"),
        limit: JSONL_LINE_MAX_BYTES,
        actual,
    })
}

fn check_input_budget(
    resource: &'static str,
    relative_path: &str,
    limit: u64,
    actual: u64,
) -> Result<(), StorageError> {
    if actual <= limit {
        return Ok(());
    }
    Err(StorageError::InputBudgetExceeded {
        resource,
        relative_path: relative_path.to_owned(),
        limit,
        actual,
    })
}

fn check_managed_files_budget(actual: u64) -> Result<(), StorageError> {
    check_input_budget("managed_file_bytes", ".", MANAGED_FILES_MAX_BYTES, actual)
}

#[cfg(test)]
fn check_subdirectory_scan_budget(actual: usize) -> Result<(), StorageError> {
    check_input_budget(
        "subdirectory_entries",
        ".",
        SUBDIRECTORY_SCAN_MAX_ENTRIES as u64,
        actual as u64,
    )
}

fn parse_versioned_json<T: DeserializeOwned>(
    bytes: &[u8],
    relative_path: &str,
) -> Result<T, StorageError> {
    let value: Value =
        serde_json::from_slice(bytes).map_err(|error| StorageError::CorruptFile {
            relative_path: relative_path.to_owned(),
            line: Some(error.line()),
            message: "file is not valid JSON".to_owned(),
        })?;
    let schema = schema_version(&value, relative_path, None)?;
    validate_schema(schema, relative_path)?;
    serde_json::from_value(value).map_err(|_| StorageError::CorruptFile {
        relative_path: relative_path.to_owned(),
        line: None,
        message: "file does not match the v1 protocol shape".to_owned(),
    })
}

fn parse_versioned_json_line<T: DeserializeOwned>(
    line: &str,
    relative_path: &str,
    line_number: usize,
) -> Result<T, StorageError> {
    let value: Value = serde_json::from_str(line).map_err(|_| StorageError::CorruptFile {
        relative_path: relative_path.to_owned(),
        line: Some(line_number),
        message: "operation line is not valid JSON".to_owned(),
    })?;
    let schema = schema_version(&value, relative_path, Some(line_number))?;
    validate_schema(schema, relative_path)?;
    serde_json::from_value(value).map_err(|_| StorageError::CorruptFile {
        relative_path: relative_path.to_owned(),
        line: Some(line_number),
        message: "operation line does not match the v1 protocol shape".to_owned(),
    })
}

fn schema_version(
    value: &Value,
    relative_path: &str,
    line: Option<usize>,
) -> Result<u64, StorageError> {
    value
        .get("schemaVersion")
        .and_then(Value::as_u64)
        .ok_or_else(|| StorageError::CorruptFile {
            relative_path: relative_path.to_owned(),
            line,
            message: "schemaVersion is missing or invalid".to_owned(),
        })
}

fn atomic_write(path: &Path, bytes: &[u8], relative_path: &str) -> Result<(), StorageError> {
    let parent = path.parent().ok_or_else(|| StorageError::InvalidPath {
        message: format!("{relative_path} has no parent directory"),
    })?;
    if path.exists() {
        reject_symlink(path, relative_path)?;
    }
    let mut temporary = NamedTempFile::new_in(parent)
        .map_err(|error| map_io("create_temporary_file", parent, error))?;
    temporary
        .write_all(bytes)
        .map_err(|error| map_io("write_temporary_file", temporary.path(), error))?;
    temporary
        .flush()
        .map_err(|error| map_io("flush_temporary_file", temporary.path(), error))?;
    temporary
        .as_file()
        .sync_all()
        .map_err(|error| map_io("fsync_temporary_file", temporary.path(), error))?;
    temporary
        .persist(path)
        .map_err(|error| map_io("atomic_rename", path, error.error))?;
    sync_parent_directory(parent)?;
    Ok(())
}

#[cfg(unix)]
fn sync_parent_directory(parent: &Path) -> Result<(), StorageError> {
    File::open(parent)
        .and_then(|directory| directory.sync_all())
        .map_err(|error| map_io("fsync_parent_directory", parent, error))
}

#[cfg(not(unix))]
fn sync_parent_directory(_parent: &Path) -> Result<(), StorageError> {
    Ok(())
}

fn read_bytes_with_limit(
    path: &Path,
    relative_path: &str,
    limit: u64,
    resource: &'static str,
) -> Result<Vec<u8>, StorageError> {
    if !path.exists() {
        return Err(StorageError::NotFound {
            path: path_string(path),
        });
    }
    let metadata =
        fs::symlink_metadata(path).map_err(|error| map_io("read_file_metadata", path, error))?;
    if metadata.file_type().is_symlink() || !metadata.is_file() {
        return Err(StorageError::CorruptFile {
            relative_path: relative_path.to_owned(),
            line: None,
            message: "protocol path is not a regular file".to_owned(),
        });
    }
    check_input_budget(resource, relative_path, limit, metadata.len())?;
    fs::read(path).map_err(|error| map_io("read_file", path, error))
}

fn reject_symlink(path: &Path, relative_path: &str) -> Result<(), StorageError> {
    let metadata = fs::symlink_metadata(path).map_err(|error| {
        if error.kind() == io::ErrorKind::NotFound {
            StorageError::NotFound {
                path: path_string(path),
            }
        } else {
            map_io("read_symlink_metadata", path, error)
        }
    })?;
    if metadata.file_type().is_symlink() {
        return Err(StorageError::CorruptFile {
            relative_path: relative_path.to_owned(),
            line: None,
            message: "protocol files cannot be symbolic links".to_owned(),
        });
    }
    if !metadata.is_file() {
        return Err(StorageError::CorruptFile {
            relative_path: relative_path.to_owned(),
            line: None,
            message: "protocol path is not a regular file".to_owned(),
        });
    }
    Ok(())
}

fn protocol_files_with_extension(
    directory: &Path,
    extension: &str,
) -> Result<Vec<PathBuf>, StorageError> {
    let entries =
        fs::read_dir(directory).map_err(|error| map_io("read_directory", directory, error))?;
    let mut files = Vec::new();
    let mut entry_count = 0usize;
    for entry in entries {
        let entry = entry.map_err(|error| map_io("read_directory_entry", directory, error))?;
        entry_count =
            entry_count
                .checked_add(1)
                .ok_or_else(|| StorageError::InputBudgetExceeded {
                    resource: "subdirectory_entries",
                    relative_path: path_string(directory),
                    limit: SUBDIRECTORY_SCAN_MAX_ENTRIES as u64,
                    actual: SUBDIRECTORY_SCAN_MAX_ENTRIES as u64 + 1,
                })?;
        check_input_budget(
            "subdirectory_entries",
            &path_string(directory),
            SUBDIRECTORY_SCAN_MAX_ENTRIES as u64,
            entry_count as u64,
        )?;
        let path = entry.path();
        if path.extension().and_then(|value| value.to_str()) == Some(extension) {
            files.push(path);
        }
    }
    Ok(files)
}

fn ensure_subdirectory_entry_budget_after_create(
    directory: &Path,
    target: &Path,
) -> Result<(), StorageError> {
    if target.exists() {
        return Ok(());
    }
    let entries =
        fs::read_dir(directory).map_err(|error| map_io("read_directory", directory, error))?;
    let mut count = 0usize;
    for entry in entries {
        entry.map_err(|error| map_io("read_directory_entry", directory, error))?;
        count = count.saturating_add(1);
        check_input_budget(
            "subdirectory_entries",
            &path_string(directory),
            SUBDIRECTORY_SCAN_MAX_ENTRIES as u64,
            count as u64,
        )?;
    }
    check_input_budget(
        "subdirectory_entries",
        &path_string(directory),
        SUBDIRECTORY_SCAN_MAX_ENTRIES as u64,
        count.saturating_add(1) as u64,
    )
}

fn managed_protocol_files(root: &Path) -> Result<Vec<(PathBuf, String, u64)>, StorageError> {
    let mut files = Vec::new();
    let manifest = root.join(MANIFEST_FILE);
    files.push((
        manifest.clone(),
        MANIFEST_FILE.to_owned(),
        protocol_file_size(&manifest, MANIFEST_FILE)?,
    ));
    for (directory_name, extension) in [
        (SNAPSHOTS_DIRECTORY, "json"),
        (OPERATIONS_DIRECTORY, "jsonl"),
    ] {
        let directory = ensure_protocol_directory(root, directory_name, false)?;
        for path in protocol_files_with_extension(&directory, extension)? {
            let relative_path = format!("{directory_name}/{}", file_name(&path)?);
            let size = protocol_file_size(&path, &relative_path)?;
            files.push((path, relative_path, size));
        }
    }
    Ok(files)
}

fn protocol_file_size(path: &Path, relative_path: &str) -> Result<u64, StorageError> {
    let metadata =
        fs::symlink_metadata(path).map_err(|error| map_io("read_file_metadata", path, error))?;
    if metadata.file_type().is_symlink() || !metadata.is_file() {
        return Err(StorageError::CorruptFile {
            relative_path: relative_path.to_owned(),
            line: None,
            message: "protocol path is not a regular file".to_owned(),
        });
    }
    Ok(metadata.len())
}

fn managed_files_size(root: &Path) -> Result<u64, StorageError> {
    let mut total = 0u64;
    for (_, relative_path, size) in managed_protocol_files(root)? {
        let (resource, limit) = if relative_path == MANIFEST_FILE {
            ("manifest_bytes", MANIFEST_MAX_BYTES)
        } else {
            ("protocol_file_bytes", PROTOCOL_FILE_MAX_BYTES)
        };
        check_input_budget(resource, &relative_path, limit, size)?;
        total = total
            .checked_add(size)
            .ok_or_else(|| StorageError::InputBudgetExceeded {
                resource: "managed_file_bytes",
                relative_path: ".".to_owned(),
                limit: MANAGED_FILES_MAX_BYTES,
                actual: MANAGED_FILES_MAX_BYTES + 1,
            })?;
    }
    Ok(total)
}

fn enforce_managed_files_input_budget(root: &Path) -> Result<(), StorageError> {
    check_managed_files_budget(managed_files_size(root)?)
}

fn enforce_projected_managed_files_budget(
    root: &Path,
    target: &Path,
    replacement_size: u64,
    removed_paths: &[PathBuf],
) -> Result<(), StorageError> {
    let mut projected = 0u64;
    for (path, relative_path, size) in managed_protocol_files_for_projection(root)? {
        if path == target || removed_paths.iter().any(|removed| removed == &path) {
            continue;
        }
        let (resource, limit) = if relative_path == MANIFEST_FILE {
            ("manifest_bytes", MANIFEST_MAX_BYTES)
        } else {
            ("protocol_file_bytes", PROTOCOL_FILE_MAX_BYTES)
        };
        check_input_budget(resource, &relative_path, limit, size)?;
        projected =
            projected
                .checked_add(size)
                .ok_or_else(|| StorageError::InputBudgetExceeded {
                    resource: "managed_file_bytes",
                    relative_path: ".".to_owned(),
                    limit: MANAGED_FILES_MAX_BYTES,
                    actual: MANAGED_FILES_MAX_BYTES + 1,
                })?;
    }
    projected = projected.checked_add(replacement_size).ok_or_else(|| {
        StorageError::InputBudgetExceeded {
            resource: "managed_file_bytes",
            relative_path: ".".to_owned(),
            limit: MANAGED_FILES_MAX_BYTES,
            actual: MANAGED_FILES_MAX_BYTES + 1,
        }
    })?;
    check_managed_files_budget(projected)
}

fn managed_protocol_files_for_projection(
    root: &Path,
) -> Result<Vec<(PathBuf, String, u64)>, StorageError> {
    let mut files = Vec::new();
    let manifest = root.join(MANIFEST_FILE);
    if manifest.exists() {
        files.push((
            manifest.clone(),
            MANIFEST_FILE.to_owned(),
            protocol_file_size(&manifest, MANIFEST_FILE)?,
        ));
    }
    for (directory_name, extension) in [
        (SNAPSHOTS_DIRECTORY, "json"),
        (OPERATIONS_DIRECTORY, "jsonl"),
    ] {
        let directory = ensure_protocol_directory(root, directory_name, false)?;
        for path in protocol_files_with_extension(&directory, extension)? {
            let relative_path = format!("{directory_name}/{}", file_name(&path)?);
            let size = protocol_file_size(&path, &relative_path)?;
            files.push((path, relative_path, size));
        }
    }
    Ok(files)
}

fn enforce_projected_snapshot_publication_budget(
    root: &Path,
    snapshot_target: &Path,
    snapshot_size: u64,
    manifest_size: u64,
    prune_paths: &[PathBuf],
) -> Result<(), StorageError> {
    let manifest_path = root.join(MANIFEST_FILE);
    let mut projected = managed_files_size(root)?;
    projected = projected.saturating_sub(protocol_file_size(&manifest_path, MANIFEST_FILE)?);
    if snapshot_target.exists() {
        projected = projected.saturating_sub(protocol_file_size(
            snapshot_target,
            &path_string(snapshot_target),
        )?);
    }
    projected = projected
        .checked_add(snapshot_size)
        .and_then(|value| value.checked_add(manifest_size))
        .ok_or_else(|| StorageError::InputBudgetExceeded {
            resource: "managed_file_bytes",
            relative_path: ".".to_owned(),
            limit: MANAGED_FILES_MAX_BYTES,
            actual: MANAGED_FILES_MAX_BYTES + 1,
        })?;
    check_managed_files_budget(projected)?;
    for path in prune_paths {
        if path.exists() && path != snapshot_target {
            projected = projected.saturating_sub(protocol_file_size(path, &path_string(path))?);
        }
    }
    check_managed_files_budget(projected)
}

fn snapshot_prune_paths(
    root: &Path,
    current: &SnapshotReference,
) -> Result<Vec<PathBuf>, StorageError> {
    let directory = ensure_protocol_directory(root, SNAPSHOTS_DIRECTORY, false)?;
    let mut revisions = Vec::new();
    for path in protocol_files_with_extension(&directory, "json")? {
        let name = file_name(&path)?;
        let Some(revision) = name
            .strip_prefix("snapshot-")
            .and_then(|value| value.strip_suffix(".json"))
            .and_then(|value| value.parse::<u64>().ok())
        else {
            continue;
        };
        if revision != current.revision {
            revisions.push((revision, path));
        }
    }
    revisions.sort_by(|left, right| right.0.cmp(&left.0));
    let keep = revisions
        .iter()
        .take(SNAPSHOT_BACKUP_COUNT)
        .map(|(revision, _)| *revision)
        .collect::<BTreeSet<_>>();
    Ok(revisions
        .into_iter()
        .filter_map(|(revision, path)| (!keep.contains(&revision)).then_some(path))
        .collect())
}

fn remove_pruned_snapshots(paths: &[PathBuf]) -> Result<(), StorageError> {
    for path in paths {
        fs::remove_file(path).map_err(|error| map_io("remove_snapshot_backup", path, error))?;
    }
    Ok(())
}

fn count_operation_logs(root: &Path) -> Result<usize, StorageError> {
    let directory = ensure_protocol_directory(root, OPERATIONS_DIRECTORY, false)?;
    Ok(protocol_files_with_extension(&directory, "jsonl")?
        .into_iter()
        .filter(|path| {
            path.file_stem()
                .and_then(|value| value.to_str())
                .is_some_and(|device_id| validate_device_id(device_id).is_ok())
        })
        .count())
}

fn file_name(path: &Path) -> Result<String, StorageError> {
    path.file_name()
        .and_then(|value| value.to_str())
        .map(str::to_owned)
        .ok_or_else(|| StorageError::CorruptFile {
            relative_path: path_string(path),
            line: None,
            message: "protocol file name is not valid UTF-8".to_owned(),
        })
}

fn is_safe_file_name(value: &str) -> bool {
    Path::new(value).file_name().and_then(|name| name.to_str()) == Some(value)
}

fn sha256_hex(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

fn map_io(operation: &'static str, path: &Path, error: io::Error) -> StorageError {
    if error.kind() == io::ErrorKind::PermissionDenied {
        StorageError::PermissionDenied {
            operation,
            path: path_string(path),
        }
    } else {
        StorageError::Io {
            operation,
            path: path_string(path),
            message: error.to_string(),
        }
    }
}

fn path_string(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;

    #[cfg(unix)]
    use std::os::unix::fs::PermissionsExt;

    use serde_json::json;
    use tempfile::tempdir;

    use super::*;

    const FILE_CONTENT_MARKER: &str = "sync-file-content-must-not-appear-in-errors";

    #[test]
    fn appends_the_default_library_name_to_application_data() {
        assert_eq!(
            default_music_library_directory(Path::new(
                "/Users/demo/Library/Application Support/app.amadeus.music"
            )),
            "/Users/demo/Library/Application Support/app.amadeus.music/Amadeus Library"
        );
    }

    #[test]
    fn opens_or_initializes_the_default_library_with_one_protocol_projection() {
        let app_data = tempdir().expect("create application-data fixture");
        let opened = open_or_initialize_default_music_library(app_data.path(), "dataset-first")
            .expect("initialize default music library");

        assert_eq!(opened.status.dataset_id, "dataset-first");
        assert_eq!(opened.protocol.manifest.dataset_id, "dataset-first");
        assert_eq!(opened.status.directory_path, opened.protocol.directory_path);
        assert!(Path::new(&opened.status.directory_path).ends_with("Amadeus Library"));

        let reopened = open_or_initialize_default_music_library(
            app_data.path(),
            "dataset-must-not-replace-existing",
        )
        .expect("reopen default music library");
        assert_eq!(reopened.status.dataset_id, "dataset-first");

        let watch = prepare_sync_directory_watch(&reopened.status.directory_path)
            .expect("prepare lightweight watch");
        assert_eq!(watch.0, reopened.status.directory_path);
        assert_eq!(watch.1, "dataset-first");
    }

    #[test]
    fn migrates_a_library_by_copying_without_deleting_the_source() {
        let source_parent = tempdir().expect("create source fixture");
        let source = source_parent.path().join("documents-amadeus");
        let initialized = initialize_music_library(&path_string(&source), "dataset-migrate")
            .expect("initialize source library");
        let app_data = tempdir().expect("create application-data fixture");

        let migrated = migrate_music_library_to_default(
            &initialized.status.directory_path,
            app_data.path(),
            "dataset-migrate",
        )
        .expect("migrate library");

        assert_eq!(migrated.status.dataset_id, "dataset-migrate");
        let canonical_app_data = fs::canonicalize(app_data.path()).expect("canonical app data");
        assert!(Path::new(&migrated.status.directory_path).starts_with(canonical_app_data));
        assert!(source.join(MANIFEST_FILE).is_file());
        let reopened = migrate_music_library_to_default(
            &initialized.status.directory_path,
            app_data.path(),
            "dataset-migrate",
        )
        .expect("reuse completed migration");
        assert_eq!(
            reopened.status.directory_path,
            migrated.status.directory_path
        );
    }

    #[cfg(unix)]
    struct DirectoryModeGuard {
        path: PathBuf,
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

    fn assert_error_does_not_contain_file_content(error: &StorageError) {
        let serialized = serde_json::to_string(error).expect("storage error should serialize");
        assert!(
            !serialized.contains(FILE_CONTENT_MARKER),
            "storage error exposed protocol file content: {serialized}"
        );
    }

    fn deeply_nested_json(depth: usize) -> String {
        format!(
            "{}\"{FILE_CONTENT_MARKER}\"{}",
            "[".repeat(depth),
            "]".repeat(depth)
        )
    }

    fn operation(dataset_id: &str, sequence: u64) -> OperationRecord {
        OperationRecord {
            schema_version: SUPPORTED_SCHEMA_VERSION,
            operation_id: format!("device-a:{sequence}"),
            dataset_id: dataset_id.to_owned(),
            device_id: "device-a".to_owned(),
            sequence,
            observed_version_vector: BTreeMap::new(),
            logical_time: sequence,
            entity_type: "playlist".to_owned(),
            entity_id: "playlist-1".to_owned(),
            semantic_operation: "rename".to_owned(),
            payload: json!({"name": format!("Playlist {sequence}")}),
            occurred_at: None,
        }
    }

    fn snapshot(dataset_id: &str, revision: u64) -> SnapshotDocument {
        SnapshotDocument {
            schema_version: SUPPORTED_SCHEMA_VERSION,
            dataset_id: dataset_id.to_owned(),
            revision,
            state: json!({"revision": revision}),
        }
    }

    #[test]
    fn protocol_input_budget_matches_the_confirmed_v1_contract() {
        assert_eq!(MANIFEST_MAX_BYTES, 64 * 1024);
        assert_eq!(PROTOCOL_FILE_MAX_BYTES, 32 * 1024 * 1024);
        assert_eq!(MANAGED_FILES_MAX_BYTES, 128 * 1024 * 1024);
        assert_eq!(JSONL_LINE_MAX_BYTES, 1024 * 1024);
        assert_eq!(SUBDIRECTORY_SCAN_MAX_ENTRIES, 4096);
        assert_eq!(SNAPSHOT_BACKUP_COUNT, 5);
    }

    #[test]
    fn rejects_oversized_manifest_before_json_parsing() {
        let temporary = tempdir().unwrap();
        let sync = temporary.path().join("sync");
        initialize_sync_directory(sync.to_str().unwrap(), "dataset-1").unwrap();
        File::options()
            .write(true)
            .open(sync.join(MANIFEST_FILE))
            .unwrap()
            .set_len(MANIFEST_MAX_BYTES + 1)
            .unwrap();

        assert!(matches!(
            inspect_sync_directory_recovery(sync.to_str().unwrap())
                .unwrap()
                .access_mode,
            SyncDirectoryAccessMode::ReadOnly
        ));
        assert!(matches!(
            read_protocol_files(sync.to_str().unwrap()).unwrap_err(),
            StorageError::InputBudgetExceeded {
                resource: "manifest_bytes",
                ..
            }
        ));
    }

    #[test]
    fn rejects_non_empty_jsonl_line_above_one_mebibyte() {
        let temporary = tempdir().unwrap();
        let sync = temporary.path().join("sync");
        initialize_sync_directory(sync.to_str().unwrap(), "dataset-1").unwrap();
        let line = vec![b'x'; JSONL_LINE_MAX_BYTES as usize + 1];
        fs::write(sync.join(OPERATIONS_DIRECTORY).join("device-a.jsonl"), line).unwrap();

        assert!(matches!(
            read_protocol_files(sync.to_str().unwrap()).unwrap_err(),
            StorageError::InputBudgetExceeded {
                resource: "jsonl_line_bytes",
                actual,
                ..
            } if actual == JSONL_LINE_MAX_BYTES + 1
        ));
    }

    #[test]
    fn exact_directory_and_cumulative_budgets_are_enforced_by_shared_guards() {
        assert!(check_subdirectory_scan_budget(SUBDIRECTORY_SCAN_MAX_ENTRIES).is_ok());
        assert!(matches!(
            check_subdirectory_scan_budget(SUBDIRECTORY_SCAN_MAX_ENTRIES + 1).unwrap_err(),
            StorageError::InputBudgetExceeded {
                resource: "subdirectory_entries",
                ..
            }
        ));
        assert!(check_managed_files_budget(MANAGED_FILES_MAX_BYTES).is_ok());
        assert!(matches!(
            check_managed_files_budget(MANAGED_FILES_MAX_BYTES + 1).unwrap_err(),
            StorageError::InputBudgetExceeded {
                resource: "managed_file_bytes",
                ..
            }
        ));
    }

    #[test]
    fn snapshot_publication_keeps_current_plus_five_recent_valid_backups() {
        let temporary = tempdir().unwrap();
        let sync = temporary.path().join("sync");
        initialize_sync_directory(sync.to_str().unwrap(), "dataset-1").unwrap();
        for revision in 1..=8 {
            write_snapshot(sync.to_str().unwrap(), snapshot("dataset-1", revision)).unwrap();
        }

        let protocol = read_protocol_files(sync.to_str().unwrap()).unwrap();
        let revisions = protocol
            .snapshots
            .iter()
            .map(|snapshot| snapshot.revision)
            .collect::<Vec<_>>();
        assert_eq!(revisions, vec![3, 4, 5, 6, 7, 8]);
        assert_eq!(protocol.manifest.current_snapshot.unwrap().revision, 8);
    }

    #[test]
    fn corruption_blocks_writes_without_overwriting_protocol_files() {
        let temporary = tempdir().unwrap();
        let sync = temporary.path().join("sync");
        initialize_sync_directory(sync.to_str().unwrap(), "dataset-1").unwrap();
        write_snapshot(sync.to_str().unwrap(), snapshot("dataset-1", 1)).unwrap();
        fs::write(sync.join(MANIFEST_FILE), b"not-json").unwrap();
        let damaged_manifest = fs::read(sync.join(MANIFEST_FILE)).unwrap();

        assert!(matches!(
            append_operation(sync.to_str().unwrap(), operation("dataset-1", 1)).unwrap_err(),
            StorageError::ReadOnlyRecoveryRequired { .. }
        ));
        assert_eq!(
            fs::read(sync.join(MANIFEST_FILE)).unwrap(),
            damaged_manifest
        );
        assert!(!sync
            .join(OPERATIONS_DIRECTORY)
            .join("device-a.jsonl")
            .exists());
    }

    #[test]
    fn user_selected_valid_snapshot_restores_manifest_without_guessing() {
        let temporary = tempdir().unwrap();
        let sync = temporary.path().join("sync");
        initialize_sync_directory(sync.to_str().unwrap(), "dataset-1").unwrap();
        write_snapshot(sync.to_str().unwrap(), snapshot("dataset-1", 1)).unwrap();
        write_snapshot(sync.to_str().unwrap(), snapshot("dataset-1", 2)).unwrap();
        fs::write(sync.join(MANIFEST_FILE), b"not-json").unwrap();

        let inspection = inspect_sync_directory_recovery(sync.to_str().unwrap()).unwrap();
        assert_eq!(inspection.access_mode, SyncDirectoryAccessMode::ReadOnly);
        assert_eq!(inspection.recovery_snapshots.len(), 2);
        let selected = inspection
            .recovery_snapshots
            .iter()
            .find(|candidate| candidate.revision == 1)
            .unwrap()
            .clone();

        let restored = restore_selected_snapshot(sync.to_str().unwrap(), selected).unwrap();
        assert_eq!(restored.access_mode, SyncDirectoryAccessMode::ReadWrite);
        assert_eq!(
            read_protocol_files(sync.to_str().unwrap())
                .unwrap()
                .manifest
                .current_snapshot
                .unwrap()
                .revision,
            1
        );
    }

    #[cfg(unix)]
    #[test]
    fn manifest_permission_failure_preserves_the_last_valid_protocol_state() {
        let temporary = tempdir().expect("temp directory");
        let sync = temporary.path().join("sync");
        initialize_sync_directory(sync.to_str().unwrap(), FILE_CONTENT_MARKER)
            .expect("initialize sync directory");
        write_snapshot(
            sync.to_str().unwrap(),
            SnapshotDocument {
                schema_version: SUPPORTED_SCHEMA_VERSION,
                dataset_id: FILE_CONTENT_MARKER.to_owned(),
                revision: 1,
                state: json!({"playlists": []}),
            },
        )
        .expect("write initial snapshot");
        let before = read_protocol_files(sync.to_str().unwrap()).expect("read initial protocol");
        let before_manifest_bytes =
            fs::read(sync.join(MANIFEST_FILE)).expect("read initial manifest bytes");

        let permissions = DirectoryModeGuard::make_read_only(&sync);
        let error = write_manifest(
            sync.to_str().unwrap(),
            ManifestDocument {
                schema_version: SUPPORTED_SCHEMA_VERSION,
                dataset_id: FILE_CONTENT_MARKER.to_owned(),
                current_snapshot: None,
            },
        )
        .unwrap_err();
        assert!(matches!(error, StorageError::PermissionDenied { .. }));
        assert_error_does_not_contain_file_content(&error);
        drop(permissions);

        let after = read_protocol_files(sync.to_str().unwrap()).expect("read preserved protocol");
        assert_eq!(after.manifest, before.manifest);
        assert_eq!(after.snapshots, before.snapshots);
        assert_eq!(after.operations, before.operations);
        assert_eq!(
            fs::read(sync.join(MANIFEST_FILE)).expect("read preserved manifest bytes"),
            before_manifest_bytes
        );
    }

    #[cfg(unix)]
    #[test]
    fn snapshot_permission_failure_preserves_the_last_valid_snapshot_and_manifest() {
        let temporary = tempdir().expect("temp directory");
        let sync = temporary.path().join("sync");
        initialize_sync_directory(sync.to_str().unwrap(), "dataset-1")
            .expect("initialize sync directory");
        write_snapshot(
            sync.to_str().unwrap(),
            SnapshotDocument {
                schema_version: SUPPORTED_SCHEMA_VERSION,
                dataset_id: "dataset-1".to_owned(),
                revision: 1,
                state: json!({"playlists": []}),
            },
        )
        .expect("write initial snapshot");
        let before = read_protocol_files(sync.to_str().unwrap()).expect("read initial protocol");
        let before_manifest_bytes =
            fs::read(sync.join(MANIFEST_FILE)).expect("read initial manifest bytes");
        let before_snapshot_bytes =
            fs::read(sync.join(SNAPSHOTS_DIRECTORY).join("snapshot-1.json"))
                .expect("read initial snapshot bytes");

        let permissions = DirectoryModeGuard::make_read_only(&sync.join(SNAPSHOTS_DIRECTORY));
        let error = write_snapshot(
            sync.to_str().unwrap(),
            SnapshotDocument {
                schema_version: SUPPORTED_SCHEMA_VERSION,
                dataset_id: "dataset-1".to_owned(),
                revision: 2,
                state: json!({"marker": FILE_CONTENT_MARKER}),
            },
        )
        .unwrap_err();
        assert!(matches!(error, StorageError::PermissionDenied { .. }));
        assert_error_does_not_contain_file_content(&error);
        drop(permissions);

        let after = read_protocol_files(sync.to_str().unwrap()).expect("read preserved protocol");
        assert_eq!(after.manifest, before.manifest);
        assert_eq!(after.snapshots, before.snapshots);
        assert_eq!(after.operations, before.operations);
        assert_eq!(
            fs::read(sync.join(MANIFEST_FILE)).expect("read preserved manifest bytes"),
            before_manifest_bytes
        );
        assert_eq!(
            fs::read(sync.join(SNAPSHOTS_DIRECTORY).join("snapshot-1.json"))
                .expect("read preserved snapshot bytes"),
            before_snapshot_bytes
        );
        assert!(!sync
            .join(SNAPSHOTS_DIRECTORY)
            .join("snapshot-2.json")
            .exists());
    }

    #[cfg(unix)]
    #[test]
    fn operation_permission_failure_preserves_the_last_valid_log() {
        let temporary = tempdir().expect("temp directory");
        let sync = temporary.path().join("sync");
        initialize_sync_directory(sync.to_str().unwrap(), "dataset-1")
            .expect("initialize sync directory");
        append_operation(sync.to_str().unwrap(), operation("dataset-1", 1))
            .expect("append initial operation");
        let before = read_protocol_files(sync.to_str().unwrap()).expect("read initial protocol");
        let operation_log = sync.join(OPERATIONS_DIRECTORY).join("device-a.jsonl");
        let before_operation_bytes =
            fs::read(&operation_log).expect("read initial operation bytes");

        let permissions = DirectoryModeGuard::make_read_only(&sync.join(OPERATIONS_DIRECTORY));
        let mut attempted = operation("dataset-1", 2);
        attempted.payload = json!({"name": FILE_CONTENT_MARKER});
        let error = append_operation(sync.to_str().unwrap(), attempted).unwrap_err();
        assert!(matches!(error, StorageError::PermissionDenied { .. }));
        assert_error_does_not_contain_file_content(&error);
        drop(permissions);

        let after = read_protocol_files(sync.to_str().unwrap()).expect("read preserved protocol");
        assert_eq!(after.manifest, before.manifest);
        assert_eq!(after.snapshots, before.snapshots);
        assert_eq!(after.operations, before.operations);
        assert_eq!(
            fs::read(&operation_log).expect("read preserved operation bytes"),
            before_operation_bytes
        );
    }

    #[test]
    fn rejects_relative_directory_path() {
        let error = initialize_sync_directory("relative/path", "dataset-1").unwrap_err();
        assert!(matches!(error, StorageError::InvalidPath { .. }));
    }

    #[test]
    fn initializes_and_validates_protocol_directory() {
        let temporary = tempdir().unwrap();
        let sync = temporary.path().join("sync");
        let status = initialize_sync_directory(sync.to_str().unwrap(), "dataset-1").unwrap();
        assert_eq!(status.schema_version, SUPPORTED_SCHEMA_VERSION);
        assert_eq!(status.dataset_id, "dataset-1");
        assert!(sync.join(MANIFEST_FILE).is_file());
        validate_sync_directory(sync.to_str().unwrap()).unwrap();
    }

    #[test]
    fn snapshot_publish_updates_manifest_and_round_trips() {
        let temporary = tempdir().unwrap();
        let sync = temporary.path().join("sync");
        initialize_sync_directory(sync.to_str().unwrap(), "dataset-1").unwrap();
        write_snapshot(
            sync.to_str().unwrap(),
            SnapshotDocument {
                schema_version: SUPPORTED_SCHEMA_VERSION,
                dataset_id: "dataset-1".to_owned(),
                revision: 1,
                state: json!({"playlists": []}),
            },
        )
        .unwrap();
        let protocol = read_protocol_files(sync.to_str().unwrap()).unwrap();
        assert_eq!(protocol.snapshots.len(), 1);
        assert_eq!(protocol.manifest.current_snapshot.unwrap().revision, 1);
    }

    #[test]
    fn operation_log_append_is_atomic_and_idempotent() {
        let temporary = tempdir().unwrap();
        let sync = temporary.path().join("sync");
        initialize_sync_directory(sync.to_str().unwrap(), "dataset-1").unwrap();
        let first = append_operation(sync.to_str().unwrap(), operation("dataset-1", 1)).unwrap();
        assert!(first.appended);
        let duplicate =
            append_operation(sync.to_str().unwrap(), operation("dataset-1", 1)).unwrap();
        assert!(!duplicate.appended);
        let protocol = read_protocol_files(sync.to_str().unwrap()).unwrap();
        assert_eq!(protocol.operations.len(), 1);
    }

    #[test]
    fn rejects_sensitive_snapshot_content_before_write() {
        let temporary = tempdir().unwrap();
        let sync = temporary.path().join("sync");
        initialize_sync_directory(sync.to_str().unwrap(), "dataset-1").unwrap();
        let error = write_snapshot(
            sync.to_str().unwrap(),
            SnapshotDocument {
                schema_version: SUPPORTED_SCHEMA_VERSION,
                dataset_id: "dataset-1".to_owned(),
                revision: 1,
                state: json!({"apiKey": "fixture-secret"}),
            },
        )
        .unwrap_err();
        assert!(matches!(error, StorageError::SensitiveDataRejected { .. }));
        assert!(!sync
            .join(SNAPSHOTS_DIRECTORY)
            .join("snapshot-1.json")
            .exists());
    }

    #[test]
    fn rejects_common_secret_and_temporary_audio_fields_without_echoing_values() {
        let cases = [
            ("cookie", "credential"),
            ("SESSDATA", "credential"),
            ("bili_jct", "credential"),
            ("apiKey", "credential"),
            ("llmApiKey", "credential"),
            ("authorization", "credential"),
            ("accessToken", "credential"),
            ("refreshToken", "credential"),
            ("qrCodeKey", "credential"),
            ("clientSecret", "credential"),
            ("password", "credential"),
            ("audioUrl", "temporary_audio_url"),
            ("playbackUrl", "temporary_audio_url"),
            ("streamUrl", "temporary_audio_url"),
            ("baseUrl", "temporary_audio_url"),
            ("backupUrls", "temporary_audio_url"),
        ];

        for (field, expected_category) in cases {
            let secret_value = format!("must-not-echo-{field}");
            let error =
                reject_sensitive_value(&json!({ (field): secret_value.clone() }), "payload")
                    .unwrap_err();
            assert!(matches!(
                error,
                StorageError::SensitiveDataRejected { category, .. }
                    if category == expected_category
            ));
            let serialized = serde_json::to_string(&error).expect("serialize safe error");
            assert!(!serialized.contains(&secret_value));
        }
    }

    #[test]
    fn reports_corrupt_and_incompatible_manifest() {
        let temporary = tempdir().unwrap();
        let corrupt = temporary.path().join("corrupt");
        initialize_sync_directory(corrupt.to_str().unwrap(), "dataset-1").unwrap();
        fs::write(corrupt.join(MANIFEST_FILE), b"not-json").unwrap();
        assert!(matches!(
            validate_sync_directory(corrupt.to_str().unwrap()).unwrap_err(),
            StorageError::CorruptFile { .. }
        ));

        let incompatible = temporary.path().join("incompatible");
        initialize_sync_directory(incompatible.to_str().unwrap(), "dataset-1").unwrap();
        fs::write(
            incompatible.join(MANIFEST_FILE),
            br#"{"schemaVersion":2,"datasetId":"dataset-1","currentSnapshot":null}"#,
        )
        .unwrap();
        assert!(matches!(
            validate_sync_directory(incompatible.to_str().unwrap()).unwrap_err(),
            StorageError::SchemaIncompatible { found: 2, .. }
        ));
    }

    #[test]
    fn rejects_manifest_snapshot_path_traversal_without_echoing_file_content() {
        let temporary = tempdir().unwrap();
        let sync = temporary.path().join("sync");
        initialize_sync_directory(sync.to_str().unwrap(), "dataset-1").unwrap();
        fs::write(
            sync.join(MANIFEST_FILE),
            format!(
                r#"{{"schemaVersion":1,"datasetId":"dataset-1","currentSnapshot":{{"revision":1,"fileName":"../../{FILE_CONTENT_MARKER}","sha256":"{}"}}}}"#,
                "0".repeat(64)
            ),
        )
        .unwrap();

        let error = read_protocol_files(sync.to_str().unwrap()).unwrap_err();
        assert!(matches!(error, StorageError::CorruptFile { .. }));
        assert_error_does_not_contain_file_content(&error);
    }

    #[test]
    fn ignores_protocol_shaped_files_below_the_fixed_directory_depth() {
        let temporary = tempdir().unwrap();
        let sync = temporary.path().join("sync");
        initialize_sync_directory(sync.to_str().unwrap(), "dataset-1").unwrap();
        let nested_snapshots = sync.join(SNAPSHOTS_DIRECTORY).join("nested");
        let nested_operations = sync.join(OPERATIONS_DIRECTORY).join("nested");
        fs::create_dir(&nested_snapshots).unwrap();
        fs::create_dir(&nested_operations).unwrap();
        fs::write(
            nested_snapshots.join("snapshot-1.json"),
            FILE_CONTENT_MARKER,
        )
        .unwrap();
        fs::write(
            nested_operations.join("device-a.jsonl"),
            FILE_CONTENT_MARKER,
        )
        .unwrap();

        let protocol = read_protocol_files(sync.to_str().unwrap()).unwrap();
        assert!(protocol.snapshots.is_empty());
        assert!(protocol.operations.is_empty());
    }

    #[test]
    fn rejects_noncanonical_snapshot_file_name_without_echoing_contents() {
        let temporary = tempdir().unwrap();
        let sync = temporary.path().join("sync");
        initialize_sync_directory(sync.to_str().unwrap(), "dataset-1").unwrap();
        fs::write(
            sync.join(SNAPSHOTS_DIRECTORY).join("snapshot-one.json"),
            format!(
                r#"{{"schemaVersion":1,"datasetId":"dataset-1","revision":1,"state":{{"marker":"{FILE_CONTENT_MARKER}"}}}}"#
            ),
        )
        .unwrap();

        let error = read_protocol_files(sync.to_str().unwrap()).unwrap_err();
        assert!(matches!(error, StorageError::CorruptFile { .. }));
        assert_error_does_not_contain_file_content(&error);
    }

    #[test]
    fn serde_default_recursion_limit_rejects_deep_manifest_snapshot_and_operation() {
        let temporary = tempdir().unwrap();
        let deeply_nested = deeply_nested_json(256);

        let manifest_sync = temporary.path().join("manifest-sync");
        initialize_sync_directory(manifest_sync.to_str().unwrap(), "dataset-1").unwrap();
        fs::write(
            manifest_sync.join(MANIFEST_FILE),
            format!(
                r#"{{"schemaVersion":1,"datasetId":"dataset-1","currentSnapshot":null,"unknown":{deeply_nested}}}"#
            ),
        )
        .unwrap();
        let manifest_error = read_protocol_files(manifest_sync.to_str().unwrap()).unwrap_err();
        assert!(matches!(manifest_error, StorageError::CorruptFile { .. }));
        assert_error_does_not_contain_file_content(&manifest_error);

        let snapshot_sync = temporary.path().join("snapshot-sync");
        initialize_sync_directory(snapshot_sync.to_str().unwrap(), "dataset-1").unwrap();
        fs::write(
            snapshot_sync
                .join(SNAPSHOTS_DIRECTORY)
                .join("snapshot-1.json"),
            format!(
                r#"{{"schemaVersion":1,"datasetId":"dataset-1","revision":1,"state":{deeply_nested}}}"#
            ),
        )
        .unwrap();
        let snapshot_error = read_protocol_files(snapshot_sync.to_str().unwrap()).unwrap_err();
        assert!(matches!(snapshot_error, StorageError::CorruptFile { .. }));
        assert_error_does_not_contain_file_content(&snapshot_error);

        let operation_sync = temporary.path().join("operation-sync");
        initialize_sync_directory(operation_sync.to_str().unwrap(), "dataset-1").unwrap();
        fs::write(
            operation_sync
                .join(OPERATIONS_DIRECTORY)
                .join("device-a.jsonl"),
            format!(
                r#"{{"schemaVersion":1,"operationId":"device-a:1","datasetId":"dataset-1","deviceId":"device-a","sequence":1,"observedVersionVector":{{}},"logicalTime":1,"entityType":"playlist","entityId":"playlist-1","semanticOperation":"rename","payload":{deeply_nested},"occurredAt":null}}"#
            ),
        )
        .unwrap();
        let operation_error = read_protocol_files(operation_sync.to_str().unwrap()).unwrap_err();
        assert!(matches!(operation_error, StorageError::CorruptFile { .. }));
        assert_error_does_not_contain_file_content(&operation_error);
    }

    #[test]
    fn rejects_invalid_protocol_fields_without_echoing_contents() {
        let temporary = tempdir().unwrap();

        let manifest_sync = temporary.path().join("manifest-sync");
        initialize_sync_directory(manifest_sync.to_str().unwrap(), "dataset-1").unwrap();
        fs::write(
            manifest_sync.join(MANIFEST_FILE),
            format!(
                r#"{{"schemaVersion":1,"datasetId":{{"marker":"{FILE_CONTENT_MARKER}"}},"currentSnapshot":null}}"#
            ),
        )
        .unwrap();
        let manifest_error = read_protocol_files(manifest_sync.to_str().unwrap()).unwrap_err();
        assert!(matches!(manifest_error, StorageError::CorruptFile { .. }));
        assert_error_does_not_contain_file_content(&manifest_error);

        let snapshot_sync = temporary.path().join("snapshot-sync");
        initialize_sync_directory(snapshot_sync.to_str().unwrap(), "dataset-1").unwrap();
        fs::write(
            snapshot_sync
                .join(SNAPSHOTS_DIRECTORY)
                .join("snapshot-1.json"),
            format!(
                r#"{{"schemaVersion":1,"datasetId":"dataset-1","revision":{{"marker":"{FILE_CONTENT_MARKER}"}},"state":{{}}}}"#
            ),
        )
        .unwrap();
        let snapshot_error = read_protocol_files(snapshot_sync.to_str().unwrap()).unwrap_err();
        assert!(matches!(snapshot_error, StorageError::CorruptFile { .. }));
        assert_error_does_not_contain_file_content(&snapshot_error);

        let operation_sync = temporary.path().join("operation-sync");
        initialize_sync_directory(operation_sync.to_str().unwrap(), "dataset-1").unwrap();
        fs::write(
            operation_sync
                .join(OPERATIONS_DIRECTORY)
                .join("device-a.jsonl"),
            format!(
                r#"{{"schemaVersion":1,"operationId":"device-a:1","datasetId":"dataset-1","deviceId":"device-a","sequence":1,"observedVersionVector":{{"../{FILE_CONTENT_MARKER}":1}},"logicalTime":1,"entityType":"playlist","entityId":"playlist-1","semanticOperation":"rename","payload":{{}},"occurredAt":null}}"#
            ),
        )
        .unwrap();
        let operation_error = read_protocol_files(operation_sync.to_str().unwrap()).unwrap_err();
        assert!(matches!(
            operation_error,
            StorageError::InvalidIdentifier {
                field: "deviceId",
                ..
            }
        ));
        assert_error_does_not_contain_file_content(&operation_error);
    }

    #[test]
    fn persisted_dataset_and_sensitive_field_errors_do_not_echo_file_content() {
        let temporary = tempdir().unwrap();

        let snapshot_dataset_sync = temporary.path().join("snapshot-dataset-sync");
        initialize_sync_directory(snapshot_dataset_sync.to_str().unwrap(), "dataset-1").unwrap();
        fs::write(
            snapshot_dataset_sync
                .join(SNAPSHOTS_DIRECTORY)
                .join("snapshot-1.json"),
            format!(
                r#"{{"schemaVersion":1,"datasetId":"{FILE_CONTENT_MARKER}","revision":1,"state":{{}}}}"#
            ),
        )
        .unwrap();
        let snapshot_dataset_error =
            read_protocol_files(snapshot_dataset_sync.to_str().unwrap()).unwrap_err();
        assert!(matches!(
            snapshot_dataset_error,
            StorageError::CorruptFile { .. }
        ));
        assert_error_does_not_contain_file_content(&snapshot_dataset_error);

        let snapshot_sensitive_sync = temporary.path().join("snapshot-sensitive-sync");
        initialize_sync_directory(snapshot_sensitive_sync.to_str().unwrap(), "dataset-1").unwrap();
        fs::write(
            snapshot_sensitive_sync
                .join(SNAPSHOTS_DIRECTORY)
                .join("snapshot-1.json"),
            format!(
                r#"{{"schemaVersion":1,"datasetId":"dataset-1","revision":1,"state":{{"{FILE_CONTENT_MARKER}":{{"apiKey":"secret"}}}}}}"#
            ),
        )
        .unwrap();
        let snapshot_sensitive_error =
            read_protocol_files(snapshot_sensitive_sync.to_str().unwrap()).unwrap_err();
        assert!(matches!(
            snapshot_sensitive_error,
            StorageError::SensitiveDataRejected {
                ref field_path,
                ..
            } if field_path == "state"
        ));
        assert_error_does_not_contain_file_content(&snapshot_sensitive_error);

        let operation_dataset_sync = temporary.path().join("operation-dataset-sync");
        initialize_sync_directory(operation_dataset_sync.to_str().unwrap(), "dataset-1").unwrap();
        fs::write(
            operation_dataset_sync
                .join(OPERATIONS_DIRECTORY)
                .join("device-a.jsonl"),
            format!(
                r#"{{"schemaVersion":1,"operationId":"device-a:1","datasetId":"{FILE_CONTENT_MARKER}","deviceId":"device-a","sequence":1,"observedVersionVector":{{}},"logicalTime":1,"entityType":"playlist","entityId":"playlist-1","semanticOperation":"rename","payload":{{}},"occurredAt":null}}"#
            ),
        )
        .unwrap();
        let operation_dataset_error =
            read_protocol_files(operation_dataset_sync.to_str().unwrap()).unwrap_err();
        assert!(matches!(
            operation_dataset_error,
            StorageError::CorruptFile { .. }
        ));
        assert_error_does_not_contain_file_content(&operation_dataset_error);

        let operation_sensitive_sync = temporary.path().join("operation-sensitive-sync");
        initialize_sync_directory(operation_sensitive_sync.to_str().unwrap(), "dataset-1").unwrap();
        fs::write(
            operation_sensitive_sync
                .join(OPERATIONS_DIRECTORY)
                .join("device-a.jsonl"),
            format!(
                r#"{{"schemaVersion":1,"operationId":"device-a:1","datasetId":"dataset-1","deviceId":"device-a","sequence":1,"observedVersionVector":{{}},"logicalTime":1,"entityType":"playlist","entityId":"playlist-1","semanticOperation":"rename","payload":{{"{FILE_CONTENT_MARKER}":{{"apiKey":"secret"}}}},"occurredAt":null}}"#
            ),
        )
        .unwrap();
        let operation_sensitive_error =
            read_protocol_files(operation_sensitive_sync.to_str().unwrap()).unwrap_err();
        assert!(matches!(
            operation_sensitive_error,
            StorageError::SensitiveDataRejected {
                ref field_path,
                ..
            } if field_path == "payload"
        ));
        assert_error_does_not_contain_file_content(&operation_sensitive_error);
    }

    #[test]
    fn opaque_operation_payload_is_deserialized_but_never_executed() {
        let temporary = tempdir().unwrap();
        let sync = temporary.path().join("sync");
        initialize_sync_directory(sync.to_str().unwrap(), "dataset-1").unwrap();
        let sentinel = temporary.path().join("must-not-exist");
        let mut opaque_operation = operation("dataset-1", 1);
        opaque_operation.payload = json!({
            "command": "create-file",
            "path": sentinel.to_string_lossy(),
        });
        let encoded = serde_json::to_vec(&opaque_operation).unwrap();
        fs::write(
            sync.join(OPERATIONS_DIRECTORY).join("device-a.jsonl"),
            encoded,
        )
        .unwrap();

        let protocol = read_protocol_files(sync.to_str().unwrap()).unwrap();
        assert_eq!(protocol.operations.len(), 1);
        assert!(!sentinel.exists());
    }

    #[cfg(unix)]
    #[test]
    fn rejects_protocol_directory_symlink_escape() {
        use std::os::unix::fs::symlink;

        let temporary = tempdir().unwrap();
        let sync = temporary.path().join("sync");
        let outside = temporary.path().join("outside");
        initialize_sync_directory(sync.to_str().unwrap(), "dataset-1").unwrap();
        fs::create_dir(&outside).unwrap();
        fs::remove_dir(sync.join(SNAPSHOTS_DIRECTORY)).unwrap();
        symlink(&outside, sync.join(SNAPSHOTS_DIRECTORY)).unwrap();

        let error = read_protocol_files(sync.to_str().unwrap()).unwrap_err();
        assert!(matches!(error, StorageError::DangerousPath { .. }));
    }

    #[cfg(unix)]
    #[test]
    fn rejects_symlinked_protocol_files_without_reading_targets() {
        use std::os::unix::fs::symlink;

        let temporary = tempdir().unwrap();
        let outside = temporary.path().join("outside.json");
        fs::write(&outside, FILE_CONTENT_MARKER).unwrap();

        let manifest_sync = temporary.path().join("manifest-sync");
        initialize_sync_directory(manifest_sync.to_str().unwrap(), "dataset-1").unwrap();
        fs::remove_file(manifest_sync.join(MANIFEST_FILE)).unwrap();
        symlink(&outside, manifest_sync.join(MANIFEST_FILE)).unwrap();
        let manifest_error = read_protocol_files(manifest_sync.to_str().unwrap()).unwrap_err();
        assert!(matches!(manifest_error, StorageError::CorruptFile { .. }));
        assert_error_does_not_contain_file_content(&manifest_error);

        let snapshot_sync = temporary.path().join("snapshot-sync");
        initialize_sync_directory(snapshot_sync.to_str().unwrap(), "dataset-1").unwrap();
        symlink(
            &outside,
            snapshot_sync
                .join(SNAPSHOTS_DIRECTORY)
                .join("snapshot-1.json"),
        )
        .unwrap();
        let snapshot_error = read_protocol_files(snapshot_sync.to_str().unwrap()).unwrap_err();
        assert!(matches!(snapshot_error, StorageError::CorruptFile { .. }));
        assert_error_does_not_contain_file_content(&snapshot_error);

        let operation_sync = temporary.path().join("operation-sync");
        initialize_sync_directory(operation_sync.to_str().unwrap(), "dataset-1").unwrap();
        symlink(
            &outside,
            operation_sync
                .join(OPERATIONS_DIRECTORY)
                .join("device-a.jsonl"),
        )
        .unwrap();
        let operation_error = read_protocol_files(operation_sync.to_str().unwrap()).unwrap_err();
        assert!(matches!(operation_error, StorageError::CorruptFile { .. }));
        assert_error_does_not_contain_file_content(&operation_error);
    }
}
