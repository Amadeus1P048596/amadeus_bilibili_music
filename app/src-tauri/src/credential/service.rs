use std::sync::Mutex;

use super::{CredentialFailureKind, CredentialVault, CredentialVaultError, SecretBytes};

pub struct CredentialService {
    vault: Box<dyn CredentialVault>,
    operation_lock: Mutex<()>,
}

impl CredentialService {
    pub fn new(vault: Box<dyn CredentialVault>) -> Self {
        Self {
            vault,
            operation_lock: Mutex::new(()),
        }
    }

    pub fn save_and_verify(&self, secret: SecretBytes) -> Result<(), CredentialVaultError> {
        let _operation = self.lock_operations()?;
        let previous = self.vault.load()?;
        if let Err(error) = self.vault.save(secret.expose()) {
            self.restore_previous(previous.as_ref())?;
            return Err(error);
        }

        let verified = match self.vault.load() {
            Ok(stored) => stored.is_some_and(|stored| stored.expose() == secret.expose()),
            Err(error) => {
                self.restore_previous(previous.as_ref())?;
                return Err(error);
            }
        };
        if verified {
            return Ok(());
        }

        self.restore_previous(previous.as_ref())?;
        Err(CredentialVaultError::new(CredentialFailureKind::Corrupt))
    }

    fn restore_previous(&self, previous: Option<&SecretBytes>) -> Result<(), CredentialVaultError> {
        match previous {
            Some(previous) => self.vault.save(previous.expose())?,
            None => self.vault.delete()?,
        }
        Ok(())
    }

    pub fn load(&self) -> Result<Option<SecretBytes>, CredentialVaultError> {
        let _operation = self.lock_operations()?;
        self.vault.load()
    }

    pub fn delete(&self) -> Result<(), CredentialVaultError> {
        let _operation = self.lock_operations()?;
        self.vault.delete()
    }

    fn lock_operations(&self) -> Result<std::sync::MutexGuard<'_, ()>, CredentialVaultError> {
        self.operation_lock
            .lock()
            .map_err(|_| CredentialVaultError::new(CredentialFailureKind::Unavailable))
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use super::*;

    #[derive(Default)]
    struct FakeVault {
        stored: Mutex<Option<Vec<u8>>>,
        corrupt_next_verification: Mutex<bool>,
        corrupt_next_read: Mutex<bool>,
    }

    impl CredentialVault for FakeVault {
        fn save(&self, secret: &[u8]) -> Result<(), CredentialVaultError> {
            *self.stored.lock().unwrap() = Some(secret.to_vec());
            let mut corrupt_after_save = self.corrupt_next_verification.lock().unwrap();
            if *corrupt_after_save {
                *self.corrupt_next_read.lock().unwrap() = true;
                *corrupt_after_save = false;
            }
            Ok(())
        }

        fn load(&self) -> Result<Option<SecretBytes>, CredentialVaultError> {
            let mut value = self.stored.lock().unwrap().clone();
            let mut corrupt = self.corrupt_next_read.lock().unwrap();
            if *corrupt {
                value = Some(b"corrupt".to_vec());
                *corrupt = false;
            }
            Ok(value.map(SecretBytes::new))
        }

        fn delete(&self) -> Result<(), CredentialVaultError> {
            *self.stored.lock().unwrap() = None;
            Ok(())
        }
    }

    #[test]
    fn save_is_verified_before_success() {
        let service = CredentialService::new(Box::new(FakeVault::default()));
        service
            .save_and_verify(SecretBytes::new(b"synthetic-marker".to_vec()))
            .unwrap();
        assert_eq!(
            service.load().unwrap().unwrap().expose(),
            b"synthetic-marker"
        );
    }

    #[test]
    fn failed_verification_restores_previous_secret() {
        let vault = FakeVault::default();
        *vault.stored.lock().unwrap() = Some(b"previous".to_vec());
        *vault.corrupt_next_verification.lock().unwrap() = true;
        let service = CredentialService::new(Box::new(vault));

        let error = service
            .save_and_verify(SecretBytes::new(b"replacement".to_vec()))
            .unwrap_err();
        assert_eq!(error.kind(), CredentialFailureKind::Corrupt);
        assert_eq!(service.load().unwrap().unwrap().expose(), b"previous");
    }

    #[test]
    fn delete_is_observable_as_absent() {
        let service = CredentialService::new(Box::new(FakeVault::default()));
        service
            .save_and_verify(SecretBytes::new(b"synthetic-marker".to_vec()))
            .unwrap();
        service.delete().unwrap();
        assert!(service.load().unwrap().is_none());
    }
}
