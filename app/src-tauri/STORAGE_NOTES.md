# Amadeus sync-directory storage skeleton

This module implements the confirmed filesystem boundary from `docs/sync-protocol-options.md` and `docs/technical-architecture.md` without implementing business merge policy.

## Local v1 transport contract

- `manifest.json`: `schemaVersion`, `datasetId`, optional `currentSnapshot` reference and SHA-256.
- `snapshots/snapshot-<revision>.json`: schema/dataset/revision plus opaque domain `state`.
- `operations/<device-id>.jsonl`: the confirmed operation envelope fields, one JSON object per line.
- Manifest, snapshot and operation-log replacement use a temporary file in the target directory, file `fsync`, atomic persist/rename and parent-directory `fsync` on Unix.
- Existing protocol files are rejected if they are symbolic links. The `snapshots` and `operations` directories must resolve inside the selected root.
- Only an explicit absolute path is accepted. Filesystem roots and the user's home directory are rejected, including after canonicalization.
- Cookie, `SESSDATA`, `bili_jct`, API keys, refresh/QR tokens and fields representing temporary audio/playback URLs are rejected recursively before snapshot or operation publication.
- On macOS and Windows, a fresh local profile resolves its initial library to the application-local data directory plus `Amadeus Library` (`Application Support` on macOS). This avoids automatic access to privacy-protected user Documents. A legacy configured Documents library is copied once into the application location before normal startup; the source is never deleted automatically, and the preference changes only after the copied protocol opens successfully.

The v1 structs are a local transport skeleton needed to exercise storage. Domain `state` and operation `payload` remain opaque JSON; storage must not derive playlist, recommendation or tombstone behavior from them.

## Commands

| Command | JavaScript argument keys |
| --- | --- |
| `storage_default_music_library_directory` | none |
| `storage_initialize_sync_directory` | `directoryPath`, `datasetId` |
| `storage_validate_sync_directory` | `directoryPath` |
| `storage_write_manifest` | `directoryPath`, `manifest` |
| `storage_write_snapshot` | `directoryPath`, `snapshot` |
| `storage_append_operation` | `directoryPath`, `operation` |
| `storage_read_protocol_files` | `directoryPath` |

All DTO fields use camelCase. Errors are serialized with a snake_case `kind` discriminator.

## Problem cards

### Problem #STORAGE-1

**Module:** Protocol schema freeze

**Missing information:** The product documents confirm the directory shape and minimum operation fields, but explicitly leave the final v1 field schema for review.

**Implemented boundary:** A minimal `schemaVersion=1` transport skeleton. Unknown domain state remains opaque JSON.

**Need confirmation:** Freeze field compatibility and migration rules before production data exists.

**Impact:** Manifest/snapshot/log backward compatibility.

### Problem #STORAGE-2

**Module:** Tombstone and compaction

**Missing information:** Tombstone TTL, active-device expiry and long-offline-device behavior are unresolved.

**Implemented boundary:** Operations can carry tombstone semantics in opaque payloads, but storage does not expire or compact them.

**Need confirmation:** Close the existing protocol problem card before implementing compaction.

**Impact:** Directory growth and deleted-record resurrection prevention.

### Problem #STORAGE-3

**Module:** Backup and recovery policy

**Missing information:** Backup count/retention, automatic rollback and quarantine behavior are unresolved.

**Implemented boundary:** Atomic writes preserve the prior target until rename; corruption and incompatible schema return typed errors. No rolling backup is created.

**Need confirmation:** Define backup retention and user-facing recovery before implementing it.

**Impact:** Recovery UX and disk usage.

### Problem #STORAGE-4

**Module:** Multi-process/external-writer coordination

**Missing information:** Cross-process file locking and external sync-provider race behavior are not frozen.

**Implemented boundary:** Tauri commands are serialized inside one Amadeus process. Atomic publication prevents half-written targets, but it does not claim cross-process transactions.

**Need confirmation:** Select a cross-process lock/version-precondition design if multiple writers must modify the same device log concurrently.

**Impact:** Lost-update protection under concurrent external writers.
