//! Tests added by TASK-QA-01 (mutation testing). Each one is derived from a written requirement
//! (`.ai-context/security-model.md`, `.ai-context/domain.md`, `api-contract.md` or the module's
//! own contract) and closes a gap that `cargo mutants` found: a deliberate error in the code that
//! no existing test detected.

use telemetry_crypto_core::kdf::{derive_shared_key, HKDF_INFO, HKDF_SALT};
use telemetry_crypto_core::symmetric::{decrypt_bytes, encrypt_bytes};
use telemetry_crypto_core::{
    find_placeholders, generate_admin_keypair, manifest_commitment, rut, safety_code,
    verify_commitment, CanonicalMark, Category, ConsentDescriptions, ConsentFlags, CryptoError,
    EnrollmentManifest, EnrollmentQr, MarkLocation, Rut, RutError, MAX_QR_PAYLOAD_LEN,
};

const VECTOR_FILE: &str = include_str!("vectors/attendance-mark-v1.json");

/// First mark of the reference vectors (valid by construction).
fn valid_mark() -> CanonicalMark {
    let doc: serde_json::Value = serde_json::from_str(VECTOR_FILE).expect("vector json");
    serde_json::from_value(doc["vectors"][0]["mark"].clone()).expect("vector mark")
}

fn mark_with_location(lat: f64, lon: f64, accuracy_m: f64) -> CanonicalMark {
    let mut mark = valid_mark();
    mark.location = Some(MarkLocation {
        lat,
        lon,
        accuracy_m,
    });
    mark
}

// --- Attendance mark (ATT-03, ATT-08): coordinates and timestamps ---------------------------

#[test]
fn mark_location_accepts_the_closed_coordinate_ranges() {
    // WGS-84 latitude is [-90, 90] and longitude [-180, 180], both ends included.
    for (lat, lon) in [(-90.0, 0.0), (90.0, 0.0), (0.0, -180.0), (0.0, 180.0)] {
        assert!(
            mark_with_location(lat, lon, 5.0).validate().is_ok(),
            "({lat}, {lon}) is a real point and must be accepted"
        );
    }
    // A perfect fix (accuracy 0 m) is non-negative and valid.
    assert!(mark_with_location(-33.45, -70.66, 0.0).validate().is_ok());
}

#[test]
fn mark_location_rejects_values_outside_the_ranges() {
    for (lat, lon, acc) in [
        (-90.5, 0.0, 5.0),
        (90.5, 0.0, 5.0),
        (0.0, -180.5, 5.0),
        (0.0, 180.5, 5.0),
        (f64::NAN, 0.0, 5.0),
        (0.0, f64::NAN, 5.0),
        (0.0, 0.0, f64::NAN),
        (0.0, 0.0, -0.1),
    ] {
        let result = mark_with_location(lat, lon, acc).validate();
        assert!(
            matches!(result, Err(CryptoError::InvalidInput(_))),
            "({lat}, {lon}, {acc}) must be rejected, got {result:?}"
        );
    }
}

#[test]
fn mark_timestamps_must_be_exactly_yyyy_mm_ddthh_mm_ssz() {
    // R38 art. 11 and api-contract §9.3: second precision, UTC, fixed 20-character form.
    // Dates without zero padding are parseable but not canonical, so they change the hash.
    for ts in [
        "2026-1-11T08:59:58Z",
        "2026-10-1T08:59:58Z",
        "2026-10-11T8:59:58Z",
        "02026-10-11T08:59:58Z",
    ] {
        let mut mark = valid_mark();
        mark.server_ts = ts.to_string();
        assert!(
            matches!(mark.validate(), Err(CryptoError::InvalidInput(_))),
            "server_ts {ts:?} is not canonical and must be rejected"
        );
        let mut mark = valid_mark();
        mark.device_ts = ts.to_string();
        assert!(
            matches!(mark.validate(), Err(CryptoError::InvalidInput(_))),
            "device_ts {ts:?} is not canonical and must be rejected"
        );
    }
}

// --- RUT (PORT-01): parsing errors and canonical format --------------------------------------

#[test]
fn rut_without_hyphen_reports_the_right_error() {
    // A single character cannot hold a body and a check digit.
    assert_eq!(Rut::parse("5"), Err(RutError::TooShort));
    // Two characters are a body and a check digit; body 1 is below 1.000.000.
    assert_eq!(Rut::parse("15"), Err(RutError::OutOfRange { body: 1 }));
}

#[test]
fn rut_display_and_standalone_format_use_the_canonical_form() {
    let r = Rut::parse("123456785").expect("valid RUT without punctuation");
    assert_eq!(r.to_string(), "12.345.678-5");
    assert_eq!(format!("{r}"), r.format());
    assert_eq!(rut::format(12_345_678, '5'), "12.345.678-5");
    assert_eq!(rut::format(7_654_321, '6'), "7.654.321-6");
}

// --- Legal texts (LEG-06): placeholder detection ----------------------------------------------

#[test]
fn placeholders_are_found_anywhere_in_the_text() {
    assert_eq!(find_placeholders("[RUT]"), vec!["[RUT]".to_string()]);
    assert_eq!(
        find_placeholders("Empresa [RAZÓN SOCIAL], RUT [RUT]."),
        vec!["[RAZÓN SOCIAL]".to_string(), "[RUT]".to_string()]
    );
    assert_eq!(
        find_placeholders("[MIENTRAS NO EXISTA AUTORIZACIÓN:] texto"),
        vec!["[MIENTRAS NO EXISTA AUTORIZACIÓN:]".to_string()]
    );
}

#[test]
fn placeholders_do_not_span_lines_or_unclosed_brackets() {
    assert!(find_placeholders("Texto [SIN CIERRE").is_empty());
    assert!(find_placeholders("[ABC").is_empty());
    assert!(find_placeholders("Texto [A\nB] y más").is_empty());
}

#[test]
fn empty_brackets_links_and_checkboxes_are_not_placeholders() {
    assert!(find_placeholders("[]").is_empty());
    assert!(find_placeholders("Ver [](https://example.com)").is_empty());
    assert!(find_placeholders("- [ ] tarea\n- [x] hecha\n- [X] hecha").is_empty());
    assert_eq!(
        find_placeholders("[] [x] [](https://a.cl) [NOMBRE]"),
        vec!["[NOMBRE]".to_string()]
    );
}

// --- Telemetry categories (domain.md §6) -------------------------------------------------------

const ALL_CATEGORIES: [Category; 6] = [
    Category::System,
    Category::Network,
    Category::ProductivityBasic,
    Category::ProductivityScreenshot,
    Category::Files,
    Category::Location,
];

#[test]
fn category_names_match_their_schema_serialization() {
    for category in ALL_CATEGORIES {
        let wire = serde_json::to_string(&category).expect("serialize category");
        assert_eq!(wire, format!("\"{}\"", category.as_str()));
    }
}

#[test]
fn category_endpoints_and_subcategories_follow_the_api_paths() {
    // domain.md §6: /telemetry/{system,network,productivity,files,location};
    // productivity carries BASIC or SCREENSHOT.
    let expected = [
        (Category::System, "system", None),
        (Category::Network, "network", None),
        (Category::ProductivityBasic, "productivity", Some("BASIC")),
        (
            Category::ProductivityScreenshot,
            "productivity",
            Some("SCREENSHOT"),
        ),
        (Category::Files, "files", None),
        (Category::Location, "location", None),
    ];
    for (category, endpoint, subcategory) in expected {
        assert_eq!(category.api_endpoint(), endpoint, "{category:?}");
        assert_eq!(category.subcategory(), subcategory, "{category:?}");
    }
}

// --- Enrollment (security-model.md §3): commitment, safety code, QR, descriptions -------------

fn manifest(flags: ConsentFlags, descriptions: ConsentDescriptions) -> EnrollmentManifest {
    let (_, public_key) = generate_admin_keypair();
    EnrollmentManifest::new(public_key, 1, flags, descriptions).expect("valid manifest")
}

fn all_descriptions() -> ConsentDescriptions {
    ConsentDescriptions {
        system_activity: Some("sistema".into()),
        network_activity: Some("red".into()),
        productivity_basic: Some("productividad".into()),
        productivity_screenshots: Some("capturas".into()),
        file_activity: Some("archivos".into()),
        location: Some("ubicación".into()),
    }
}

#[test]
fn commitment_verification_rejects_a_different_commitment() {
    let m = manifest(ConsentFlags::default(), ConsentDescriptions::default());
    let good = manifest_commitment(&m).expect("commitment");
    assert!(verify_commitment(&m, &good));

    let mut wrong = good.clone().into_bytes();
    wrong[0] = if wrong[0] == b'0' { b'1' } else { b'0' };
    let wrong = String::from_utf8(wrong).expect("ascii");
    assert!(!verify_commitment(&m, &wrong));
    assert!(!verify_commitment(&m, &"0".repeat(64)));
    assert!(!verify_commitment(&m, ""));
}

#[test]
fn safety_code_is_the_first_eight_bytes_modulo_ten_to_the_twelfth() {
    // u64::MAX = 18446744073709551615 → mod 10^12 = 073709551615.
    assert_eq!(
        safety_code(&format!("{}{}", "f".repeat(16), "0".repeat(48))).expect("code"),
        "0737 0955 1615"
    );
    // 0x000000e8d4a51000 = 10^12 → mod 10^12 = 0.
    assert_eq!(
        safety_code(&format!("000000e8d4a51000{}", "f".repeat(48))).expect("code"),
        "0000 0000 0000"
    );
    // 0x000000e8d4a51001 = 10^12 + 1.
    assert_eq!(
        safety_code(&format!("000000e8d4a51001{}", "0".repeat(48))).expect("code"),
        "0000 0000 0001"
    );
}

#[test]
fn consent_descriptions_keep_only_requested_categories() {
    let only_network = ConsentFlags {
        network_activity: true,
        ..ConsentFlags::default()
    };
    let m = manifest(only_network, all_descriptions());
    assert_eq!(
        m.consent_descriptions,
        ConsentDescriptions {
            network_activity: Some("red".into()),
            ..ConsentDescriptions::default()
        }
    );

    let all = ConsentFlags {
        system_activity: true,
        network_activity: true,
        productivity_basic: true,
        productivity_screenshots: true,
        file_activity: true,
        location: true,
    };
    assert_eq!(
        manifest(all, all_descriptions()).consent_descriptions,
        all_descriptions()
    );
}

fn valid_qr() -> EnrollmentQr {
    EnrollmentQr::new(
        "https://api.example.cl".into(),
        "A68K-2PZS-PC4H".into(),
        "ab".repeat(32),
    )
    .expect("valid qr")
}

#[test]
fn qr_content_of_exactly_the_maximum_length_is_accepted() {
    let json = valid_qr().to_json().expect("json");
    let padding = MAX_QR_PAYLOAD_LEN - json.len();
    let padded = format!("{{{}{}", " ".repeat(padding), &json[1..]);
    assert_eq!(padded.len(), MAX_QR_PAYLOAD_LEN);
    assert_eq!(
        EnrollmentQr::parse_payload(&padded).expect("fits"),
        valid_qr()
    );

    let too_long = format!("{{ {}", &padded[1..]);
    assert!(EnrollmentQr::parse_payload(&too_long).is_err());
}

#[test]
fn qr_commitment_must_be_64_hex_characters() {
    for commitment in ["g".repeat(64), "ab".repeat(31) + "a", "ab".repeat(33)] {
        let result = EnrollmentQr::new(
            "https://api.example.cl".into(),
            "A68K-2PZS-PC4H".into(),
            commitment.clone(),
        );
        assert!(
            matches!(result, Err(CryptoError::InvalidCommitment)),
            "{commitment} must be rejected"
        );
    }
}

// --- Telemetry envelope primitives (security-model.md §2) --------------------------------------

#[test]
fn dek_is_hkdf_sha256_with_the_specified_salt_and_info() {
    // security-model.md §2: dek ← HKDF-SHA256(ikm = ss, salt = "telemetry-v1", info = "aes256gcm").
    assert_eq!(HKDF_SALT, b"telemetry-v1");
    assert_eq!(HKDF_INFO, b"aes256gcm");
    let shared_secret = [7u8; 32];
    let hk = hkdf::Hkdf::<sha2::Sha256>::new(Some(b"telemetry-v1"), &shared_secret);
    let mut expected = [0u8; 32];
    hk.expand(b"aes256gcm", &mut expected).expect("hkdf");

    let dek = derive_shared_key(&shared_secret).expect("derive");
    assert_eq!(*dek, expected);
    assert_ne!(*derive_shared_key(&[8u8; 32]).expect("derive"), expected);
}

#[test]
fn empty_plaintext_round_trips_as_nonce_and_tag_only() {
    let dek = [3u8; 32];
    let sealed = encrypt_bytes(&dek, b"").expect("encrypt empty");
    assert_eq!(sealed.len(), 28, "nonce 12 B + tag 16 B + 0 B ciphertext");
    assert_eq!(
        decrypt_bytes(&dek, &sealed).expect("decrypt"),
        Vec::<u8>::new()
    );
}
