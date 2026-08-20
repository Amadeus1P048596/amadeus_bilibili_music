use serde::Serialize;

use crate::credential::CredentialFailureKind;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AuthenticationRequirementOrigin {
    Local,
    Remote,
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum CsrfFailureReason {
    Missing,
    Rejected,
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum VerificationEvidence {
    RemoteCodeMinus352,
    VerificationVoucher,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum BilibiliError {
    InvalidInput {
        field: &'static str,
        message: String,
    },
    AuthenticationRequired {
        capability: &'static str,
        message: &'static str,
        #[serde(skip)]
        origin: AuthenticationRequirementOrigin,
    },
    Csrf {
        capability: &'static str,
        reason: CsrfFailureReason,
        message: &'static str,
    },
    Network {
        capability: &'static str,
        message: &'static str,
    },
    HttpStatus {
        capability: &'static str,
        status: u16,
    },
    Remote {
        capability: &'static str,
        code: i64,
        message: String,
    },
    VerificationRequired {
        capability: &'static str,
        evidence: VerificationEvidence,
    },
    CapabilityUnavailable {
        capability: &'static str,
        reason: String,
    },
    ContractChanged {
        capability: &'static str,
        message: String,
    },
    CredentialStorage {
        operation: &'static str,
        reason: CredentialFailureKind,
    },
}

impl BilibiliError {
    pub fn invalid_input(field: &'static str, message: impl Into<String>) -> Self {
        Self::InvalidInput {
            field,
            message: message.into(),
        }
    }

    pub fn network(capability: &'static str) -> Self {
        Self::Network {
            capability,
            message: "Bilibili request failed",
        }
    }

    pub fn response_too_large(capability: &'static str) -> Self {
        Self::CapabilityUnavailable {
            capability,
            reason: "Bilibili response exceeded the client response-size safety limit".to_owned(),
        }
    }

    pub fn authentication_required(capability: &'static str) -> Self {
        Self::AuthenticationRequired {
            capability,
            message: "A valid Bilibili login session is required",
            origin: AuthenticationRequirementOrigin::Local,
        }
    }

    pub fn remote_authentication_required(capability: &'static str) -> Self {
        Self::AuthenticationRequired {
            capability,
            message: "A valid Bilibili login session is required",
            origin: AuthenticationRequirementOrigin::Remote,
        }
    }

    pub(crate) fn is_remote_authentication_required(&self) -> bool {
        matches!(
            self,
            Self::AuthenticationRequired {
                origin: AuthenticationRequirementOrigin::Remote,
                ..
            }
        )
    }

    pub fn csrf(capability: &'static str, reason: CsrfFailureReason) -> Self {
        Self::Csrf {
            capability,
            reason,
            message: match reason {
                CsrfFailureReason::Missing => {
                    "The authenticated Bilibili session did not contain bili_jct"
                }
                CsrfFailureReason::Rejected => "Bilibili rejected the CSRF token",
            },
        }
    }

    pub fn contract(capability: &'static str, message: impl Into<String>) -> Self {
        Self::ContractChanged {
            capability,
            message: message.into(),
        }
    }

    pub fn credential_storage(operation: &'static str, reason: CredentialFailureKind) -> Self {
        Self::CredentialStorage { operation, reason }
    }
}
