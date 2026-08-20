import type { StorageError } from "./types";

export class StorageCommandError extends Error {
  readonly storageError: StorageError;

  constructor(storageError: StorageError) {
    super(`Storage command failed: ${storageError.kind}`);
    this.name = "StorageCommandError";
    this.storageError = storageError;
  }
}

export class StorageBridgeProtocolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StorageBridgeProtocolError";
  }
}
