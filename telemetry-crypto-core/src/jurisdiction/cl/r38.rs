//! Catalogs of Resolución Exenta N°38/2024 (R38) of the Dirección del Trabajo (PORT-04): the 14
//! official abbreviations of art. 28 g. Changing the Chilean list means editing only this file
//! (and its TypeScript mirror `admin-client/src/jurisdiction/cl/r38.ts`).

use crate::jurisdiction::absence_codes::AbsenceCodeCatalog;

/// Official abbreviations of R38 art. 28 g, in the order of the resolution
/// (api-contract §9.4 v3.1). Any other value is rejected.
pub const CL_R38_ABBREVIATIONS: [&str; 14] = [
    "A.I.", "A.J", "AT", "C.T.", "D.E.J.", "H.E.", "J.O.", "L.M.", "P.G.R", "PREN.", "P.S.G.R.",
    "POSTN", "S.A", "VAC",
];

/// Chilean absence codes: `A.I.` (ausencia injustificada) only qualifies an unjustified absence
/// and `A.J` (ausencia justificada) only a justified one.
pub const CL_ABSENCE_CODES: AbsenceCodeCatalog = AbsenceCodeCatalog {
    source: "la Res. Ex. N°38 (art. 28)",
    codes: &CL_R38_ABBREVIATIONS,
    justified_only: &["A.J"],
    unjustified_only: &["A.I."],
};

#[cfg(test)]
mod tests {
    use super::*;
    use crate::jurisdiction::absence_codes::{AbsenceCodeError, AbsenceKind};

    #[test]
    fn has_the_14_abbreviations_of_art_28_g_in_order() {
        assert_eq!(
            CL_ABSENCE_CODES.codes.join(" "),
            "A.I. A.J AT C.T. D.E.J. H.E. J.O. L.M. P.G.R PREN. P.S.G.R. POSTN S.A VAC"
        );
    }

    #[test]
    fn reserved_codes_belong_to_the_list() {
        for code in CL_ABSENCE_CODES
            .justified_only
            .iter()
            .chain(CL_ABSENCE_CODES.unjustified_only)
        {
            assert!(CL_ABSENCE_CODES.contains(code), "{code}");
        }
    }

    #[test]
    fn validates_membership_exactly() {
        let c = CL_ABSENCE_CODES;
        assert_eq!(c.validate(AbsenceKind::Justified, "L.M."), Ok(()));
        assert_eq!(c.validate(AbsenceKind::Unjustified, "VAC"), Ok(()));
        for bad in ["LM", "l.m.", "LICENCIA", "", " L.M."] {
            assert_eq!(
                c.validate(AbsenceKind::Justified, bad),
                Err(AbsenceCodeError::Unknown),
                "{bad:?}"
            );
        }
    }

    #[test]
    fn rejects_codes_that_contradict_the_qualification() {
        let c = CL_ABSENCE_CODES;
        assert_eq!(
            c.validate(AbsenceKind::Justified, "A.I."),
            Err(AbsenceCodeError::ContradictsKind)
        );
        assert_eq!(
            c.validate(AbsenceKind::Unjustified, "A.J"),
            Err(AbsenceCodeError::ContradictsKind)
        );
        assert_eq!(c.validate(AbsenceKind::Justified, "A.J"), Ok(()));
        assert_eq!(c.validate(AbsenceKind::Unjustified, "A.I."), Ok(()));
    }

    #[test]
    fn codes_offered_per_kind_exclude_only_the_contradicting_one() {
        let justified: Vec<_> = CL_ABSENCE_CODES.codes_for(AbsenceKind::Justified).collect();
        let unjustified: Vec<_> = CL_ABSENCE_CODES
            .codes_for(AbsenceKind::Unjustified)
            .collect();
        assert_eq!(justified.len(), 13);
        assert_eq!(unjustified.len(), 13);
        assert!(!justified.contains(&"A.I.") && justified.contains(&"A.J"));
        assert!(!unjustified.contains(&"A.J") && unjustified.contains(&"A.I."));
    }
}
