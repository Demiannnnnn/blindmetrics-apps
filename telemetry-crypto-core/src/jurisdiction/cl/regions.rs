//! The 16 official administrative regions of Chile (PORT-04). Changing the Chilean regions or
//! their aliases means editing only this file (and its TypeScript mirror
//! `admin-client/src/jurisdiction/cl/regions.ts`, kept in parity by a test).

use crate::jurisdiction::regions::AdministrativeRegions;

/// The 16 official regions of Chile, in their canonical stored form (north to south).
pub const CL_OFFICIAL_REGIONS: [&str; 16] = [
    "Región de Arica y Parinacota",
    "Región de Tarapacá",
    "Región de Antofagasta",
    "Región de Atacama",
    "Región de Coquimbo",
    "Región de Valparaíso",
    "Región Metropolitana de Santiago",
    "Región del Libertador General Bernardo O'Higgins",
    "Región del Maule",
    "Región de Ñuble",
    "Región del Biobío",
    "Región de La Araucanía",
    "Región de Los Ríos",
    "Región de Los Lagos",
    "Región de Aysén del General Carlos Ibáñez del Campo",
    "Región de Magallanes y de la Antártica Chilena",
];

/// Chilean administrative regions with the accepted aliases of the Metropolitan Region and the
/// optional `"Región de"` / `"Región del"` prefix.
pub const CL_REGIONS: AdministrativeRegions = AdministrativeRegions {
    country_name: "Chile",
    official: &CL_OFFICIAL_REGIONS,
    aliases: &[
        ("Región Metropolitana", "Región Metropolitana de Santiago"),
        ("Metropolitana", "Región Metropolitana de Santiago"),
        ("RM", "Región Metropolitana de Santiago"),
    ],
    optional_prefixes: &["Región del ", "Región de "],
};

#[cfg(test)]
mod tests {
    use super::*;
    use crate::jurisdiction::regions::RegionError;

    #[test]
    fn has_the_16_official_regions() {
        assert_eq!(CL_REGIONS.len(), 16);
        assert!(!CL_REGIONS.is_empty());
        let mut unique = CL_OFFICIAL_REGIONS.to_vec();
        unique.sort_unstable();
        unique.dedup();
        assert_eq!(unique.len(), 16);
    }

    #[test]
    fn normalizes_official_names_aliases_and_short_forms() {
        let n = |s| CL_REGIONS.normalize(s);
        assert_eq!(n("Región de Valparaíso"), Ok("Región de Valparaíso"));
        assert_eq!(n("  región de valparaíso "), Ok("Región de Valparaíso"));
        assert_eq!(n("Valparaíso"), Ok("Región de Valparaíso"));
        assert_eq!(n("Arica y Parinacota"), Ok("Región de Arica y Parinacota"));
        assert_eq!(n("Región del Biobío"), Ok("Región del Biobío"));
        assert_eq!(n("Biobío"), Ok("Región del Biobío"));
        assert_eq!(
            n("Libertador General Bernardo O'Higgins"),
            Ok("Región del Libertador General Bernardo O'Higgins")
        );
        assert_eq!(n("Ñuble"), Ok("Región de Ñuble"));
        for alias in ["Región Metropolitana", "Metropolitana", "RM", "rm"] {
            assert_eq!(n(alias), Ok("Región Metropolitana de Santiago"), "{alias}");
        }
        assert_eq!(
            n("Región Metropolitana de Santiago"),
            Ok("Región Metropolitana de Santiago")
        );
    }

    #[test]
    fn rejects_blank_and_unknown_regions() {
        assert_eq!(CL_REGIONS.normalize(""), Err(RegionError::Empty));
        assert_eq!(CL_REGIONS.normalize("   "), Err(RegionError::Empty));
        assert_eq!(
            CL_REGIONS.normalize("Provincia de Mendoza"),
            Err(RegionError::Unknown)
        );
        assert_eq!(CL_REGIONS.normalize("Región 99"), Err(RegionError::Unknown));
        // A prefix alone is not a region.
        assert_eq!(CL_REGIONS.normalize("Región de"), Err(RegionError::Unknown));
    }

    #[test]
    fn every_short_name_normalizes_to_its_official_name() {
        for &official in &CL_OFFICIAL_REGIONS {
            let short = CL_REGIONS.short_name(official);
            assert_eq!(CL_REGIONS.normalize(short), Ok(official), "{short}");
        }
        assert_eq!(
            CL_REGIONS.short_name("Región Metropolitana de Santiago"),
            "Región Metropolitana de Santiago"
        );
        assert_eq!(CL_REGIONS.short_name("Región del Maule"), "Maule");
    }

    #[test]
    fn every_alias_points_to_an_official_region() {
        for &(alias, official) in CL_REGIONS.aliases {
            assert!(
                CL_OFFICIAL_REGIONS.contains(&official),
                "{alias} -> {official}"
            );
        }
    }
}
