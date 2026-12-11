//! Tests added by TASK-QA-01 (mutation testing) for the PIN verifier (SEC-19) and the admin key
//! backups (TASK-CRYPTO-03, `.ai-context/security-model.md`). Each test follows a documented bound
//! and closes a gap found by `cargo mutants`.

use argon2::{Algorithm, Argon2, Params, Version};
use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use chrono::{TimeZone, Utc};
use telemetry_crypto_core::symmetric::encrypt_bytes;
use telemetry_crypto_core::{
    encrypt_private_key, generate_admin_keypair, import_any_backup, import_encrypted_admin_key,
    normalize_master_password, pbkdf2_hmac_sha256, Argon2Params, BackupFormat, CryptoError,
    KeyBackupFile, PinVerifier, ARGON2_VERSION, BACKUP_FORMAT_TAG, MAX_BACKUP_FILE_BYTES,
    MAX_MASTER_PASSWORD_BYTES, MAX_PIN_MEMORY_KIB, MAX_PIN_PARALLELISM, MAX_PIN_TIME_COST,
    MIN_ARGON2_MEMORY_KIB, MIN_ARGON2_PARALLELISM, MIN_ARGON2_TIME_COST, MIN_BACKUP_PASSPHRASE_LEN,
    MIN_PIN_MEMORY_KIB, MIN_PIN_PARALLELISM, MIN_PIN_TIME_COST, PIN_HASH_LEN,
};
use zeroize::Zeroizing;

const PIN: &str = "482916";

/// Builds a verifier for `PIN` with explicit Argon2id parameters, computing the hash with the
/// `argon2` crate as an independent oracle.
fn verifier(m_kib: u32, t: u32, p: u32, salt: &[u8]) -> PinVerifier {
    let params = Params::new(m_kib, t, p, Some(PIN_HASH_LEN)).expect("argon2 params");
    let mut hash = [0u8; PIN_HASH_LEN];
    Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
        .hash_password_into(PIN.as_bytes(), salt, &mut hash)
        .expect("argon2 hash");
    PinVerifier {
        v: 1,
        salt_b64: B64.encode(salt),
        m_kib,
        t,
        p,
        hash_b64: B64.encode(hash),
    }
}

fn pin() -> Zeroizing<String> {
    Zeroizing::new(PIN.to_string())
}

// --- PIN verifier (SEC-19): m 8192..=262144, t 1..=10, p 1..=4, salt 16..=64 bytes ------------

#[test]
fn pin_verifier_accepts_parameters_at_the_lower_bounds() {
    assert!(verifier(
        MIN_PIN_MEMORY_KIB,
        MIN_PIN_TIME_COST,
        MIN_PIN_PARALLELISM,
        &[1; 16]
    )
    .verify(&pin()));
}

#[test]
fn pin_verifier_accepts_time_cost_and_lanes_at_the_upper_bounds() {
    assert!(verifier(MIN_PIN_MEMORY_KIB, MAX_PIN_TIME_COST, 1, &[2; 16]).verify(&pin()));
    assert!(verifier(MIN_PIN_MEMORY_KIB, 1, MAX_PIN_PARALLELISM, &[3; 16]).verify(&pin()));
    assert!(verifier(MIN_PIN_MEMORY_KIB, 1, 2, &[4; 16]).verify(&pin()));
}

#[test]
fn pin_verifier_accepts_memory_at_the_upper_bound() {
    assert!(verifier(MAX_PIN_MEMORY_KIB, 1, 1, &[5; 16]).verify(&pin()));
}

#[test]
fn pin_verifier_rejects_out_of_range_parameters_even_with_a_matching_hash() {
    // Each verifier holds the correct hash for its own parameters; only the bound rejects it.
    let cases = [
        verifier(MIN_PIN_MEMORY_KIB - 1, 1, 1, &[6; 16]),
        verifier(MIN_PIN_MEMORY_KIB, MAX_PIN_TIME_COST + 1, 1, &[7; 16]),
        verifier(MIN_PIN_MEMORY_KIB, 1, MAX_PIN_PARALLELISM + 1, &[8; 16]),
    ];
    for v in cases {
        assert!(
            !v.verify(&pin()),
            "m={} t={} p={} is outside the accepted bounds",
            v.m_kib,
            v.t,
            v.p
        );
    }
}

#[test]
fn pin_verifier_rejects_salts_outside_16_to_64_bytes() {
    assert!(verifier(MIN_PIN_MEMORY_KIB, 1, 1, &[9; 64]).verify(&pin()));
    assert!(!verifier(MIN_PIN_MEMORY_KIB, 1, 1, &[9; 15]).verify(&pin()));
    assert!(!verifier(MIN_PIN_MEMORY_KIB, 1, 1, &[9; 65]).verify(&pin()));
}

// --- Legacy `.vault` (v1) import ----------------------------------------------------------------

/// A v1 backup built from the documented format: PBKDF2-HMAC-SHA256 + AES-256-GCM over the
/// base64 private key.
fn v1_backup(private_key_b64: &str, passphrase: &str, iterations: u32) -> Vec<u8> {
    let salt = [11u8; 16];
    let key = pbkdf2_hmac_sha256(passphrase.as_bytes(), &salt, iterations).expect("pbkdf2");
    let sealed = encrypt_bytes(&key, private_key_b64.as_bytes()).expect("encrypt");
    serde_json::to_vec(&serde_json::json!({
        "format": BACKUP_FORMAT_TAG,
        "iterations": iterations,
        "salt": B64.encode(salt),
        "encrypted_payload": B64.encode(sealed),
    }))
    .expect("json")
}

#[test]
fn v1_passphrase_of_exactly_the_minimum_length_is_accepted() {
    let passphrase = "p".repeat(MIN_BACKUP_PASSPHRASE_LEN);
    let (private_key, public_key) = generate_admin_keypair();
    let imported = import_any_backup(&v1_backup(&private_key, &passphrase, 100_000), &passphrase)
        .expect("v1 import");
    assert_eq!(*imported.private_key_b64, private_key);
    assert_eq!(imported.public_key, public_key);
    assert_eq!(imported.format, BackupFormat::V1Legacy);

    let short = "p".repeat(MIN_BACKUP_PASSPHRASE_LEN - 1);
    assert!(matches!(
        import_encrypted_admin_key(b"{}", &short),
        Err(CryptoError::InvalidPassphrase(_))
    ));
}

#[test]
fn v1_iteration_count_outside_100k_to_10m_is_rejected_before_deriving() {
    let passphrase = "correct horse battery";
    let (private_key, _) = generate_admin_keypair();
    for iterations in [99_999, 1, 10_000_001, u32::MAX] {
        let mut backup: serde_json::Value =
            serde_json::from_slice(&v1_backup(&private_key, passphrase, 1)).expect("json");
        backup["iterations"] = iterations.into();
        let bytes = serde_json::to_vec(&backup).expect("json");
        let result = import_encrypted_admin_key(&bytes, passphrase);
        assert!(
            matches!(result, Err(CryptoError::InvalidBackup(_))),
            "{iterations} iterations must be rejected as an invalid backup, got {result:?}"
        );
    }
}

// --- `.tkb` (v2) container -----------------------------------------------------------------------

const MASTER: &str = "una clave maestra larga";

fn cheap_params() -> Argon2Params {
    Argon2Params::with_salt(
        MIN_ARGON2_MEMORY_KIB,
        MIN_ARGON2_TIME_COST,
        MIN_ARGON2_PARALLELISM,
        &[12; 16],
    )
}

fn tkb_bytes(private_key: &str) -> Vec<u8> {
    let blob = encrypt_private_key(private_key, MASTER, cheap_params()).expect("encrypt");
    let created = Utc
        .with_ymd_and_hms(2026, 12, 11, 12, 0, 0)
        .single()
        .expect("date");
    KeyBackupFile::from_blob(&blob, "Empresa", created)
        .to_json_bytes()
        .expect("json")
}

/// Pads a JSON document with trailing spaces (valid JSON whitespace) up to `len` bytes.
fn pad_to(mut bytes: Vec<u8>, len: usize) -> Vec<u8> {
    assert!(bytes.len() <= len);
    bytes.resize(len, b' ');
    bytes
}

#[test]
fn tkb_file_of_exactly_64_kib_is_accepted() {
    let (private_key, _) = generate_admin_keypair();
    let exact = pad_to(tkb_bytes(&private_key), MAX_BACKUP_FILE_BYTES);
    assert_eq!(MAX_BACKUP_FILE_BYTES, 65_536);

    KeyBackupFile::parse(&exact).expect("64 KiB is within the limit");
    let imported = import_any_backup(&exact, MASTER).expect("import");
    assert_eq!(*imported.private_key_b64, private_key);
    assert_eq!(imported.format, BackupFormat::V2);

    let mut too_big = exact;
    too_big.push(b' ');
    assert!(matches!(
        KeyBackupFile::parse(&too_big),
        Err(CryptoError::InvalidBackup(_))
    ));
    assert!(matches!(
        import_any_backup(&too_big, MASTER),
        Err(CryptoError::InvalidBackup(_))
    ));
}

#[test]
fn argon2_version_defaults_to_19_when_omitted() {
    let params: Argon2Params = serde_json::from_value(serde_json::json!({
        "memory_cost": MIN_ARGON2_MEMORY_KIB,
        "time_cost": MIN_ARGON2_TIME_COST,
        "parallelism": MIN_ARGON2_PARALLELISM,
        "salt": B64.encode([1u8; 16]),
    }))
    .expect("params without version");
    assert_eq!(params.version, ARGON2_VERSION);
    assert_eq!(params.version, 19);
    params.validate().expect("defaults are valid");
}

#[test]
fn master_password_may_use_exactly_1024_bytes() {
    let at_limit = "a".repeat(MAX_MASTER_PASSWORD_BYTES);
    assert_eq!(
        normalize_master_password(&at_limit)
            .expect("1024 bytes")
            .len(),
        1024
    );
    let over = "a".repeat(MAX_MASTER_PASSWORD_BYTES + 1);
    assert!(matches!(
        normalize_master_password(&over),
        Err(CryptoError::InvalidPassphrase(_))
    ));
}
