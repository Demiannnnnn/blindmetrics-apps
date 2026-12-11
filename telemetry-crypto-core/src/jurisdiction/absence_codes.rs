//! Country-neutral catalog of official absence / attendance codes (PORT-04).
//!
//! When an employer qualifies an absence, the optional code must belong to the official list of
//! the jurisdiction and must not contradict the chosen qualification. Core code checks both rules
//! through [`AbsenceCodeCatalog`] (one instance per jurisdiction, e.g.
//! [`super::cl::r38::CL_ABSENCE_CODES`]).

use thiserror::Error;

/// Qualification of an absence, independent of any country (PORT-04).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum AbsenceKind {
    /// The absence is justified.
    Justified,
    /// The absence is not justified.
    Unjustified,
}

/// Errors produced when validating an absence code (PORT-04).
#[derive(Error, Debug, Clone, Copy, PartialEq, Eq)]
pub enum AbsenceCodeError {
    /// The code is not in the official list.
    #[error("Absence code is not in the official list")]
    Unknown,
    /// The code exists but contradicts the qualification (e.g. an "unjustified" code on a
    /// justified absence).
    #[error("Absence code contradicts the chosen qualification")]
    ContradictsKind,
}

/// Official absence codes of a jurisdiction and their compatibility rules (PORT-04).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct AbsenceCodeCatalog {
    /// Legal source of the list, as written in user-facing messages
    /// (e.g. `"la Res. Ex. N°38 (art. 28)"`).
    pub source: &'static str,
    /// Every official code, in the order of the legal source.
    pub codes: &'static [&'static str],
    /// Codes that may only qualify a justified absence.
    pub justified_only: &'static [&'static str],
    /// Codes that may only qualify an unjustified absence.
    pub unjustified_only: &'static [&'static str],
}

impl AbsenceCodeCatalog {
    /// Whether `code` (exact, case-sensitive) is an official code.
    #[must_use]
    pub fn contains(&self, code: &str) -> bool {
        self.codes.contains(&code)
    }

    /// Whether `code` contradicts `kind` (it is reserved for the other qualification).
    #[must_use]
    pub fn contradicts(&self, kind: AbsenceKind, code: &str) -> bool {
        let reserved_for_other = match kind {
            AbsenceKind::Justified => self.unjustified_only,
            AbsenceKind::Unjustified => self.justified_only,
        };
        reserved_for_other.contains(&code)
    }

    /// Validates `code` for an absence qualified as `kind`.
    ///
    /// # Errors
    /// [`AbsenceCodeError::Unknown`] if the code is not official;
    /// [`AbsenceCodeError::ContradictsKind`] if it is reserved for the other qualification.
    pub fn validate(&self, kind: AbsenceKind, code: &str) -> Result<(), AbsenceCodeError> {
        if !self.contains(code) {
            return Err(AbsenceCodeError::Unknown);
        }
        if self.contradicts(kind, code) {
            return Err(AbsenceCodeError::ContradictsKind);
        }
        Ok(())
    }

    /// Codes that may be offered for `kind` (every code except those reserved for the other
    /// qualification), in the order of the legal source.
    pub fn codes_for(&self, kind: AbsenceKind) -> impl Iterator<Item = &'static str> + '_ {
        self.codes
            .iter()
            .copied()
            .filter(move |code| !self.contradicts(kind, code))
    }
}
