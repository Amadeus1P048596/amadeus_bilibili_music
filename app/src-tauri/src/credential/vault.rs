#[cfg(target_os = "windows")]
use std::collections::HashMap;

#[cfg(any(target_os = "macos", target_os = "windows"))]
use keyring_core::api::CredentialStoreApi;
#[cfg(any(target_os = "macos", target_os = "windows"))]
use keyring_core::{Entry, Error as KeyringError};

use super::{CredentialFailureKind, CredentialVaultError, SecretBytes};

#[cfg(any(target_os = "macos", target_os = "windows"))]
const CREDENTIAL_SERVICE: &str = "app.amadeus.music";
#[cfg(any(target_os = "macos", target_os = "windows"))]
const CREDENTIAL_ACCOUNT: &str = "bilibili-session";

pub trait CredentialVault: Send + Sync {
    fn save(&self, secret: &[u8]) -> Result<(), CredentialVaultError>;
    fn load(&self) -> Result<Option<SecretBytes>, CredentialVaultError>;
    fn delete(&self) -> Result<(), CredentialVaultError>;
}

#[cfg(any(target_os = "macos", target_os = "windows"))]
struct SystemCredentialVault {
    entry: Entry,
}

#[cfg(any(target_os = "macos", target_os = "windows"))]
impl SystemCredentialVault {
    fn new(entry: Entry) -> Self {
        Self { entry }
    }
}

#[cfg(any(target_os = "macos", target_os = "windows"))]
impl CredentialVault for SystemCredentialVault {
    fn save(&self, secret: &[u8]) -> Result<(), CredentialVaultError> {
        self.entry.set_secret(secret).map_err(Into::into)
    }

    fn load(&self) -> Result<Option<SecretBytes>, CredentialVaultError> {
        match self.entry.get_secret() {
            Ok(secret) => Ok(Some(SecretBytes::new(secret))),
            Err(KeyringError::NoEntry) => Ok(None),
            Err(error) => Err(error.into()),
        }
    }

    fn delete(&self) -> Result<(), CredentialVaultError> {
        match self.entry.delete_credential() {
            Ok(()) | Err(KeyringError::NoEntry) => Ok(()),
            Err(error) => Err(error.into()),
        }
    }
}

struct UnavailableCredentialVault {
    reason: CredentialFailureKind,
}

impl CredentialVault for UnavailableCredentialVault {
    fn save(&self, _secret: &[u8]) -> Result<(), CredentialVaultError> {
        Err(CredentialVaultError::new(self.reason))
    }

    fn load(&self) -> Result<Option<SecretBytes>, CredentialVaultError> {
        Err(CredentialVaultError::new(self.reason))
    }

    fn delete(&self) -> Result<(), CredentialVaultError> {
        Err(CredentialVaultError::new(self.reason))
    }
}

pub fn system_credential_vault() -> Box<dyn CredentialVault> {
    match build_system_credential_vault() {
        Ok(vault) => vault,
        Err(error) => Box::new(UnavailableCredentialVault {
            reason: error.kind(),
        }),
    }
}

#[cfg(target_os = "macos")]
fn build_system_credential_vault() -> Result<Box<dyn CredentialVault>, CredentialVaultError> {
    let store = apple_native_keyring_store::keychain::Store::new()?;
    let entry = store.build(CREDENTIAL_SERVICE, CREDENTIAL_ACCOUNT, None)?;
    Ok(Box::new(SystemCredentialVault::new(entry)))
}

#[cfg(target_os = "windows")]
fn build_system_credential_vault() -> Result<Box<dyn CredentialVault>, CredentialVaultError> {
    let store = windows_native_keyring_store::Store::new()?;
    let modifiers = HashMap::from([("persistence", "Local")]);
    let entry = store.build(CREDENTIAL_SERVICE, CREDENTIAL_ACCOUNT, Some(&modifiers))?;
    Ok(Box::new(SystemCredentialVault::new(entry)))
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn build_system_credential_vault() -> Result<Box<dyn CredentialVault>, CredentialVaultError> {
    Err(CredentialVaultError::new(
        CredentialFailureKind::UnsupportedPlatform,
    ))
}
