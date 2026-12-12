//! Chilean legal texts: version and placeholder markers, and the manifest of documents (PORT-05).
//!
//! The texts themselves live in `docs/md/legal/` and are embedded with `include_str!` by each app
//! (LEG-04). Their bytes are never edited here: the SHA-256 the workers and employers accept must
//! stay identical.

use std::path::{Path, PathBuf};

use crate::legal::LegalTextConfig;

/// Markers of the Chilean texts: `**Versión:** AAAA-MM-DD · notas` and `[MIENTRAS …]` blocks.
pub const CL_LEGAL_CONFIG: LegalTextConfig = LegalTextConfig {
    version_marker: "**Versión:**",
    version_note_separator: '·',
    placeholder_prefixes: &["MIENTRAS"],
};

/// Folder of the legal texts, relative to the repository root.
pub const LEGAL_TEXTS_DIR: &str = "docs/md/legal";

/// One legal document: the identifier the API uses and its file in [`LEGAL_TEXTS_DIR`].
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct LegalDocumentSpec {
    /// Identifier sent in the `document` field of the API (e.g. `EMPLOYER_TERMS`).
    pub id: &'static str,
    /// File name inside [`LEGAL_TEXTS_DIR`].
    pub file_name: &'static str,
}

impl LegalDocumentSpec {
    /// Path of the document from the repository root `repo_root`.
    #[must_use]
    pub fn path_from(&self, repo_root: &Path) -> PathBuf {
        repo_root.join(LEGAL_TEXTS_DIR).join(self.file_name)
    }
}

/// Employer terms of service (admin app).
pub const EMPLOYER_TERMS: LegalDocumentSpec = LegalDocumentSpec {
    id: "EMPLOYER_TERMS",
    file_name: "terminos-empleador.md",
};

/// Worker terms (worker app).
pub const WORKER_TERMS: LegalDocumentSpec = LegalDocumentSpec {
    id: "WORKER_TERMS",
    file_name: "terminos-trabajador.md",
};

/// Privacy policy (both apps).
pub const PRIVACY_POLICY: LegalDocumentSpec = LegalDocumentSpec {
    id: "PRIVACY_POLICY",
    file_name: "politica-privacidad.md",
};

/// Every legal document the apps embed.
pub const LEGAL_DOCUMENTS: [LegalDocumentSpec; 3] = [EMPLOYER_TERMS, WORKER_TERMS, PRIVACY_POLICY];

#[cfg(test)]
mod tests {
    use super::*;
    use crate::legal::{document_hash, find_placeholders, parse_version};

    fn repo_root() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("..")
    }

    /// LEG-04: the accepted texts keep their exact bytes. A change here needs a new version.
    #[test]
    fn test_cl_legal_documents_keep_version_and_hash() {
        let expected = [
            (
                EMPLOYER_TERMS,
                "2e248b1709c89dd175b58a0ef3f21a64aeb40c26330d0b76707a7ad72699a9e4",
            ),
            (
                WORKER_TERMS,
                "da095a64c9b3665e59ef81188dc05d551efa708a07a0a71a2ac688a89afe070c",
            ),
            (
                PRIVACY_POLICY,
                "ff98ef2f1327ea320505364c944f7e478f2d89bdbb5942873c0c755e678f443c",
            ),
        ];
        for (spec, hash) in expected {
            let text = std::fs::read_to_string(spec.path_from(&repo_root())).unwrap();
            assert_eq!(document_hash(&text), hash, "{}", spec.file_name);
            assert_eq!(parse_version(&text).as_deref(), Some("2026-10-11"));
        }
    }

    #[test]
    fn test_cl_legal_manifest_lists_each_document_once() {
        for spec in LEGAL_DOCUMENTS {
            assert!(spec.path_from(&repo_root()).is_file(), "{}", spec.file_name);
            let same_id = LEGAL_DOCUMENTS.iter().filter(|s| s.id == spec.id).count();
            assert_eq!(same_id, 1);
        }
        // LEG-06: today the texts still carry owner placeholders, so release builds stay blocked.
        let text = std::fs::read_to_string(WORKER_TERMS.path_from(&repo_root())).unwrap();
        assert!(!find_placeholders(&text).is_empty());
    }
}
