//! Country-neutral catalog of first-level administrative regions (PORT-04).
//!
//! Addresses carry a `region` field whose valid values are fixed by each country. Core code
//! validates and normalizes it through [`AdministrativeRegions`] (one instance per jurisdiction,
//! e.g. [`super::cl::regions::CL_REGIONS`]) instead of keeping its own list.

use thiserror::Error;

/// Errors produced when validating a region name (PORT-04).
#[derive(Error, Debug, Clone, Copy, PartialEq, Eq)]
pub enum RegionError {
    /// The input is empty or whitespace only.
    #[error("Region input is empty")]
    Empty,
    /// The input matches no official region, alias or short form.
    #[error("Region is not one of the official regions")]
    Unknown,
}

/// Closed set of the official administrative regions of a jurisdiction (PORT-04).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct AdministrativeRegions {
    /// Country name used in user-facing messages (e.g. `"Chile"`).
    pub country_name: &'static str,
    /// Official region names in their canonical (stored) form.
    pub official: &'static [&'static str],
    /// Accepted aliases and the official name each one stands for.
    pub aliases: &'static [(&'static str, &'static str)],
    /// Prefixes that may be omitted from an official name (checked in order; the first that
    /// matches is stripped).
    pub optional_prefixes: &'static [&'static str],
}

impl AdministrativeRegions {
    /// Number of official regions.
    #[must_use]
    pub const fn len(&self) -> usize {
        self.official.len()
    }

    /// Whether the catalog has no regions.
    #[must_use]
    pub const fn is_empty(&self) -> bool {
        self.official.is_empty()
    }

    /// Official name without its optional prefix (the short form shown in forms).
    #[must_use]
    pub fn short_name(&self, official: &'static str) -> &'static str {
        self.optional_prefixes
            .iter()
            .find_map(|prefix| official.strip_prefix(prefix))
            .unwrap_or(official)
    }

    /// Normalizes `input` to its official name. Accepts, ignoring ASCII case and surrounding
    /// whitespace: the official name, an alias, or the official name without its optional prefix.
    ///
    /// # Errors
    /// [`RegionError::Empty`] for blank input; [`RegionError::Unknown`] when nothing matches.
    pub fn normalize(&self, input: &str) -> Result<&'static str, RegionError> {
        let trimmed = input.trim();
        if trimmed.is_empty() {
            return Err(RegionError::Empty);
        }
        if let Some(&official) = self
            .official
            .iter()
            .find(|official| official.eq_ignore_ascii_case(trimmed))
        {
            return Ok(official);
        }
        if let Some(&(_, official)) = self
            .aliases
            .iter()
            .find(|(alias, _)| alias.eq_ignore_ascii_case(trimmed))
        {
            return Ok(official);
        }
        self.official
            .iter()
            .copied()
            .find(|&official| self.short_name(official).eq_ignore_ascii_case(trimmed))
            .ok_or(RegionError::Unknown)
    }
}
