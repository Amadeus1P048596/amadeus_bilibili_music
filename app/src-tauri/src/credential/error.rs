use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum CredentialFailureKind {
    UnsupportedPlatform,
    Unavailable,
    AccessDenied,
    CapacityExceeded,
    Corrupt,
    UnsupportedVersion,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CredentialVaultError {
    kind: CredentialFailureKind,
}

impl CredentialVaultError {
    pub const fn new(kind: CredentialFailureKind) -> Self {
        Self { kind }
    }

    pub const fn kind(self) -> CredentialFailureKind {
        self.kind
    }
}

impl From<keyring_core::Error> for CredentialVaultError {
    fn from(error: keyring_core::Error) -> Self {
        use keyring_core::Error;

        let kind = match error {
            Error::NoStorageAccess(_) => CredentialFailureKind::AccessDenied,
            Error::TooLong(_, _) => CredentialFailureKind::CapacityExceeded,
            Error::BadEncoding(_)
            | Error::BadDataFormat(_, _)
            | Error::BadStoreFormat(_)
            | Error::Ambiguous(_) => CredentialFailureKind::Corrupt,
            Error::NotSupportedByStore(_) | Error::NoDefaultStore => {
                CredentialFailureKind::UnsupportedPlatform
            }
            Error::PlatformFailure(_) | Error::Invalid(_, _) | Error::NoEntry => {
                CredentialFailureKind::Unavailable
            }
            _ => CredentialFailureKind::Unavailable,
        };
        Self::new(kind)
    }
}
