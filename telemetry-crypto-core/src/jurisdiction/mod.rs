//! Country-neutral jurisdiction interfaces and country layers (PORT-01, PORT-02).
//!
//! Core code consumes country-specific identifiers through [`Jurisdiction`] and [`NationalId`]
//! rather than depending directly on a country module such as [`cl::rut`], and read legal
//! limits and deadlines through [`LabourRules`] (PORT-03). Region names and official absence
//! codes come from [`AdministrativeRegions`] and [`AbsenceCodeCatalog`] (PORT-04).

pub mod absence_codes;
pub mod cl;
pub mod labour_rules;
pub mod regions;

pub use absence_codes::{AbsenceCodeCatalog, AbsenceCodeError, AbsenceKind};
pub use labour_rules::{LabourRules, WeeklyMaxEntry};
pub use regions::{AdministrativeRegions, RegionError};

use serde::{Deserialize, Serialize};
use std::fmt;
use thiserror::Error;

/// Supported legal jurisdictions (PORT-01).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum Jurisdiction {
    /// Chile (RUT / RUN, Resolución Exenta N°38/2024).
    #[default]
    Cl,
}

/// Errors produced when parsing or validating a national identifier (PORT-02).
#[derive(Error, Debug, Clone, PartialEq, Eq)]
pub enum NationalIdError {
    #[error("National ID input is empty")]
    Empty,
    #[error("{0}")]
    Invalid(String),
    #[error("National ID '{got}' is not in canonical format '{expected}'")]
    NonCanonical { expected: String, got: String },
}

/// Country-neutral interface for national / tax identifiers (PORT-02).
///
/// Implementations encapsulate country-specific parsing, check digits, canonical
/// formatting, and extraction of unpunctuated digits used by PIN policy checks (SEC-20).
pub trait NationalId {
    /// Parses and validates an identifier from raw user or wire input.
    ///
    /// # Errors
    /// Returns [`NationalIdError`] if the input is empty, malformed, or fails validation.
    fn parse(input: &str) -> Result<Self, NationalIdError>
    where
        Self: Sized;

    /// Returns the canonical string representation for storage and hashing (ATT-03).
    #[must_use]
    fn canonical_format(&self) -> String;

    /// Returns the unpunctuated digits used to prevent weak PINs derived from the ID (SEC-20).
    #[must_use]
    fn raw_digits(&self) -> String;
}

/// Validated national identifier tagged by [`Jurisdiction`] (PORT-02).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum JurisdictionId {
    /// Chilean RUT / RUN.
    Cl(cl::rut::Rut),
}

impl JurisdictionId {
    /// Returns the jurisdiction of this validated identifier.
    #[must_use]
    pub const fn jurisdiction(&self) -> Jurisdiction {
        match self {
            Self::Cl(_) => Jurisdiction::Cl,
        }
    }
}

impl NationalId for JurisdictionId {
    fn parse(input: &str) -> Result<Self, NationalIdError> {
        Jurisdiction::active().parse_national_id(input)
    }

    fn canonical_format(&self) -> String {
        match self {
            Self::Cl(rut) => rut.canonical_format(),
        }
    }

    fn raw_digits(&self) -> String {
        match self {
            Self::Cl(rut) => rut.raw_digits(),
        }
    }
}

impl fmt::Display for JurisdictionId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.canonical_format())
    }
}

impl Jurisdiction {
    /// Returns the active jurisdiction for this build (`Jurisdiction::Cl`).
    #[must_use]
    pub const fn active() -> Self {
        Self::Cl
    }

    /// Legal limits, deadlines and defaults of this jurisdiction (PORT-03).
    #[must_use]
    pub const fn labour_rules(self) -> &'static LabourRules {
        match self {
            Self::Cl => &cl::rules::CL_RULES,
        }
    }

    /// Official first-level administrative regions of this jurisdiction (PORT-04).
    #[must_use]
    pub const fn regions(self) -> &'static AdministrativeRegions {
        match self {
            Self::Cl => &cl::regions::CL_REGIONS,
        }
    }

    /// Official absence codes of this jurisdiction (PORT-04).
    #[must_use]
    pub const fn absence_codes(self) -> &'static AbsenceCodeCatalog {
        match self {
            Self::Cl => &cl::r38::CL_ABSENCE_CODES,
        }
    }

    /// Parses and validates a national identifier according to this jurisdiction's rules.
    ///
    /// # Errors
    /// Returns [`NationalIdError`] if the identifier is empty or invalid.
    pub fn parse_national_id(self, input: &str) -> Result<JurisdictionId, NationalIdError> {
        match self {
            Self::Cl => cl::rut::Rut::parse(input)
                .map(JurisdictionId::Cl)
                .map_err(NationalIdError::from),
        }
    }

    /// Validates that `input` is both a valid national identifier and already in its exact
    /// canonical string format (ATT-03, PORT-02).
    ///
    /// # Errors
    /// Returns [`NationalIdError::NonCanonical`] if valid but not in canonical format,
    /// or [`NationalIdError::Empty`] / [`NationalIdError::Invalid`] if invalid.
    pub fn validate_canonical_national_id(
        self,
        input: &str,
    ) -> Result<JurisdictionId, NationalIdError> {
        let parsed = self.parse_national_id(input)?;
        let canonical = parsed.canonical_format();
        if canonical != input {
            return Err(NationalIdError::NonCanonical {
                expected: canonical,
                got: input.to_string(),
            });
        }
        Ok(parsed)
    }
}

/// Legal parameters of [`Jurisdiction::active`] (PORT-03).
#[must_use]
pub const fn active_labour_rules() -> &'static LabourRules {
    Jurisdiction::active().labour_rules()
}

/// Administrative regions of [`Jurisdiction::active`] (PORT-04).
#[must_use]
pub const fn active_regions() -> &'static AdministrativeRegions {
    Jurisdiction::active().regions()
}

/// Absence codes of [`Jurisdiction::active`] (PORT-04).
#[must_use]
pub const fn active_absence_codes() -> &'static AbsenceCodeCatalog {
    Jurisdiction::active().absence_codes()
}

/// Parses a national identifier using [`Jurisdiction::active`].
///
/// # Errors
/// Returns [`NationalIdError`] if the input is empty or invalid.
pub fn parse_national_id(input: &str) -> Result<JurisdictionId, NationalIdError> {
    Jurisdiction::active().parse_national_id(input)
}

/// Validates a canonical national identifier using [`Jurisdiction::active`].
///
/// # Errors
/// Returns [`NationalIdError`] if invalid or not already in canonical format.
pub fn validate_canonical_national_id(input: &str) -> Result<JurisdictionId, NationalIdError> {
    Jurisdiction::active().validate_canonical_national_id(input)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Debug, PartialEq, Eq)]
    struct MockForeignId {
        canonical: String,
        digits: String,
    }

    impl NationalId for MockForeignId {
        fn parse(input: &str) -> Result<Self, NationalIdError> {
            let trimmed = input.trim();
            if trimmed.is_empty() {
                return Err(NationalIdError::Empty);
            }
            let digits: String = trimmed.chars().filter(char::is_ascii_digit).collect();
            if digits.len() != 8 {
                return Err(NationalIdError::Invalid(
                    "expected 8 digits for mock ID".to_string(),
                ));
            }
            Ok(Self {
                canonical: format!("ID-{}-{}", &digits[0..4], &digits[4..8]),
                digits,
            })
        }

        fn canonical_format(&self) -> String {
            self.canonical.clone()
        }

        fn raw_digits(&self) -> String {
            self.digits.clone()
        }
    }

    fn describe_id(id: &dyn NationalId) -> (String, String) {
        (id.canonical_format(), id.raw_digits())
    }

    #[test]
    fn test_jurisdiction_active_defaults_to_cl() {
        assert_eq!(Jurisdiction::active(), Jurisdiction::Cl);
        assert_eq!(Jurisdiction::default(), Jurisdiction::Cl);
    }

    #[test]
    fn test_national_id_parse_canonical_and_raw_digits() {
        let parsed = Jurisdiction::Cl
            .parse_national_id("12345678-5")
            .expect("valid CL national id");
        assert_eq!(parsed.jurisdiction(), Jurisdiction::Cl);
        assert_eq!(parsed.canonical_format(), "12.345.678-5");
        assert_eq!(parsed.raw_digits(), "12345678");
        assert_eq!(parsed.to_string(), "12.345.678-5");

        // Convenience active-jurisdiction parse and trait parse match
        let via_trait = JurisdictionId::parse("6000000k").expect("valid lowercase k");
        assert_eq!(via_trait.canonical_format(), "6.000.000-K");
        assert_eq!(via_trait.raw_digits(), "6000000");

        let via_fn = parse_national_id("76.123.456-0").expect("valid company id");
        assert_eq!(via_fn.canonical_format(), "76.123.456-0");
        assert_eq!(via_fn.raw_digits(), "76123456");

        // Error cases
        assert_eq!(
            parse_national_id("   ").unwrap_err(),
            NationalIdError::Empty
        );
        assert!(matches!(
            parse_national_id("12.345.678-4").unwrap_err(),
            NationalIdError::Invalid(_)
        ));
    }

    #[test]
    fn test_jurisdiction_validate_canonical_national_id() {
        let ok = validate_canonical_national_id("12.345.678-5").expect("already canonical");
        assert_eq!(ok.raw_digits(), "12345678");

        let non_canonical = validate_canonical_national_id("12345678-5").unwrap_err();
        assert_eq!(
            non_canonical,
            NationalIdError::NonCanonical {
                expected: "12.345.678-5".to_string(),
                got: "12345678-5".to_string(),
            }
        );

        assert_eq!(
            validate_canonical_national_id("").unwrap_err(),
            NationalIdError::Empty
        );
    }

    #[test]
    fn test_active_jurisdiction_exposes_regions_and_absence_codes() {
        assert_eq!(active_regions().len(), 16);
        assert_eq!(active_regions().country_name, "Chile");
        assert_eq!(
            active_regions().normalize("RM"),
            Ok("Región Metropolitana de Santiago")
        );
        assert_eq!(active_absence_codes().codes.len(), 14);
        assert_eq!(
            active_absence_codes().validate(AbsenceKind::Justified, "A.I."),
            Err(AbsenceCodeError::ContradictsKind)
        );
    }

    #[test]
    fn test_national_id_trait_polymorphic_dispatch() {
        let cl_id = Jurisdiction::Cl
            .parse_national_id("1.111.111-4")
            .expect("valid CL id");
        assert_eq!(
            describe_id(&cl_id),
            ("1.111.111-4".to_string(), "1111111".to_string())
        );

        let foreign_id = MockForeignId::parse("4829 1073").expect("valid mock foreign id");
        assert_eq!(
            describe_id(&foreign_id),
            ("ID-4829-1073".to_string(), "48291073".to_string())
        );
    }
}
