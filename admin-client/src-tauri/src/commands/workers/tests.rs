//! Tests of the worker commands (moved unchanged from `workers.rs`, PORT-06).

use super::*;
use crate::client::test_support::admin_me_json;
use crate::client::AdminApiClient;
use crate::commands::keys::generate_and_save_master_keys;
use telemetry_crypto_core::{generate_admin_keypair, verify_commitment};
use wiremock::matchers::{method, path, query_param};
use wiremock::{Mock, MockServer, ResponseTemplate};

const API_URL: &str = "https://api.example.cl/api/v1";

fn make_valid_schedule() -> ScheduleInput {
    ScheduleInput {
        journey_type: JourneyType::Fixed,
        exceptional_resolution: None,
        days: vec![ScheduleDay {
            weekday: 1,
            start: "08:30".into(),
            end: "17:30".into(),
            break_start: Some("13:00".into()),
            break_end: Some("14:00".into()),
        }],
        break_counts_as_work: false,
        disconnection: None,
        location_at_mark: false,
        effective_from: "2026-10-14".into(),
        requested_by: RequestedBy::Employer,
        note: None,
    }
}

fn make_valid_form() -> CreateWorkerForm {
    let flags = ConsentFlags {
        system_activity: true,
        network_activity: true,
        ..Default::default()
    };
    let desc = ConsentDescriptions {
        system_activity: Some("Registro de aplicaciones activas".into()),
        network_activity: Some("Navegacion de dominios laborales".into()),
        ..Default::default()
    };

    CreateWorkerForm {
        run: "12.345.678-5".into(),
        personal_email: "pedro@acme.cl".into(),
        name: "Pedro Morales".into(),
        job_title: "Técnico".into(),
        workplace_id: "wp-1".into(),
        work_mode: WorkMode::OnSite,
        art22_exempt: false,
        schedule: Some(make_valid_schedule()),
        role_type: "FIELD".into(),
        consent_flags: flags,
        consent_descriptions: desc,
        location_cause: None,
        timezone: Some("America/Santiago".into()),
        enrollment_ttl_hours: Some(24),
    }
}

fn created_worker_json(form: &CreateWorkerForm, id: &str) -> serde_json::Value {
    serde_json::json!({
        "id": id,
        "admin_id": "admin-1",
        "email": form.personal_email,
        "personal_email": form.personal_email,
        "run": "12.345.678-5",
        "name": form.name,
        "job_title": form.job_title,
        "workplace": {
            "id": form.workplace_id,
            "name": "Casa matriz",
            "address": null
        },
        "work_mode": form.work_mode,
        "art22_exempt": form.art22_exempt,
        "schedule": {
            "id": "sched-1",
            "journey_type": "FIXED",
            "days": form.schedule.as_ref().map(|s| &s.days).cloned().unwrap_or_default(),
            "break_counts_as_work": false,
            "disconnection": null,
            "location_at_mark": false,
            "effective_from": "2026-10-14",
            "requested_by": "EMPLOYER",
            "note": null,
            "created_at": "2026-10-01T10:00:00Z",
            "warnings": null
        },
        "telemetry_status": "PENDING_DECISION",
        "terms_accepted_version": null,
        "warnings": null,
        "device_identifier": null,
        "device_info": null,
        "role_type": form.role_type,
        "is_active": true,
        "status": "PENDING_ENROLLMENT",
        "status_changed_at": null,
        "consent_flags": ConsentFlags::default(),
        "requested_consent_flags": form.consent_flags,
        "consent_descriptions": form.normalized_descriptions(),
        "consent_version": 1,
        "accepted_consent_version": null,
        "consent_accepted_at": null,
        "enrollment_completed_at": null,
        "enrollment_redeemed_at": null,
        "enrollment_expires_at": "2026-10-01T10:00:00Z",
        "enrollment_expired": false,
        "work_hours_start": "08:30:00",
        "work_hours_end": "17:30:00",
        "timezone": "America/Santiago",
        "created_at": "2026-09-30T10:00:00Z",
        "updated_at": "2026-09-30T10:00:00Z"
    })
}

/// The package exactly as `telemetry-api` builds it for `admin_pub` (server-side key).
fn server_package(admin_pub: &str, worker: &serde_json::Value, code: &str) -> serde_json::Value {
    let worker: WorkerResponse = serde_json::from_value(worker.clone()).unwrap();
    let manifest = EnrollmentManifest::new(
        admin_pub.to_string(),
        worker.consent_version,
        worker.requested_consent_flags,
        worker.consent_descriptions,
    )
    .unwrap();
    let commitment = manifest_commitment(&manifest).unwrap();
    let qr = EnrollmentQr::new(API_URL.into(), code.into(), commitment.clone()).unwrap();
    serde_json::json!({
        "code": code,
        "expires_at": "2026-10-01T10:00:00Z",
        "commitment": commitment,
        "safety_code": safety_code(&commitment).unwrap(),
        "qr_payload": qr.to_payload().unwrap(),
    })
}

/// Server without a registered key (the local one gets registered first).
async fn mount_admin_without_key(server: &MockServer) {
    Mock::given(method("GET"))
        .and(path("/admins/me"))
        .respond_with(ResponseTemplate::new(200).set_body_json(admin_me_json("Acme", None)))
        .mount(server)
        .await;
    Mock::given(method("PUT"))
        .and(path("/admins/me/public-key"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "data": { "public_key": "registered", "public_key_fingerprint": "registered_fp" }
        })))
        .mount(server)
        .await;
    Mock::given(method("GET"))
        .and(path("/admins/me/devices"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({ "data": [] })))
        .mount(server)
        .await;
}

async fn mount_create(server: &MockServer, worker: serde_json::Value, package: serde_json::Value) {
    Mock::given(method("POST"))
        .and(path("/workers"))
        .respond_with(ResponseTemplate::new(201).set_body_json(serde_json::json!({
            "data": { "worker": worker, "enrollment": package }
        })))
        .mount(server)
        .await;
}

fn client_for(server: &MockServer) -> AdminApiClient {
    let client = AdminApiClient::new(server.uri());
    client.set_access_token_for_test(Some("tok".into()));
    client
}

#[test]
fn test_workers_create_office_with_location_rejected_client_side() {
    let mut form = make_valid_form();
    form.role_type = "OFFICE".into();
    form.consent_flags.location = true;
    form.consent_descriptions.location = Some("Ubicacion GPS del trabajador".into());

    let err = form.validate().unwrap_err();
    assert_eq!(err.code, "VALIDATION_ERROR");
    assert!(err.message.contains("FIELD") || err.message.contains("OFFICE"));
}

#[tokio::test]
async fn test_workers_create_verifies_server_enrollment_package() {
    let _guard = crate::keystore::KEYSTORE_TEST_MUTEX.lock().await;
    crate::keystore::init_test_vault();
    let server = MockServer::start().await;
    let local_pub = generate_and_save_master_keys().unwrap();
    let form = make_valid_form();
    let worker = created_worker_json(&form, "01912345-6789-7abc-def0-123456789aaa");
    mount_admin_without_key(&server).await;
    mount_create(
        &server,
        worker.clone(),
        server_package(&local_pub, &worker, "A68K-2PZS-PC4H"),
    )
    .await;

    let created = workers_create_with_client(&client_for(&server), form)
        .await
        .expect("workers_create failed");

    assert_eq!(created.enrollment.code, "A68K-2PZS-PC4H");
    assert_eq!(created.enrollment.safety_code.len(), 14); // "dddd dddd dddd"
    assert_eq!(created.enrollment.api_url, API_URL);
    let manifest = EnrollmentManifest::new(
        local_pub,
        created.worker.consent_version,
        created.worker.requested_consent_flags,
        created.worker.consent_descriptions,
    )
    .unwrap();
    let qr = EnrollmentQr::parse_payload(&created.enrollment.qr_payload).unwrap();
    assert!(verify_commitment(&manifest, &qr.commitment));
    assert_eq!(qr.commitment, created.enrollment.commitment);
}

#[tokio::test]
async fn test_workers_create_rejects_foreign_commitment() {
    let _guard = crate::keystore::KEYSTORE_TEST_MUTEX.lock().await;
    crate::keystore::init_test_vault();
    let server = MockServer::start().await;
    let _local_pub = generate_and_save_master_keys().unwrap();
    // A compromised server computes a consistent package over ITS OWN key.
    let (_attacker_priv, attacker_pub) = generate_admin_keypair();
    let form = make_valid_form();
    let worker = created_worker_json(&form, "01912345-6789-7abc-def0-123456789bbb");
    mount_admin_without_key(&server).await;
    mount_create(
        &server,
        worker.clone(),
        server_package(&attacker_pub, &worker, "A68K-2PZS-PC4H"),
    )
    .await;

    let err = workers_create_with_client(&client_for(&server), form)
        .await
        .unwrap_err();
    assert_eq!(err.code, "ENROLLMENT_INTEGRITY_ERROR");
}

#[tokio::test]
async fn test_workers_create_rejects_qr_payload_with_other_code() {
    let _guard = crate::keystore::KEYSTORE_TEST_MUTEX.lock().await;
    crate::keystore::init_test_vault();
    let server = MockServer::start().await;
    let local_pub = generate_and_save_master_keys().unwrap();
    let form = make_valid_form();
    let worker = created_worker_json(&form, "01912345-6789-7abc-def0-123456789ccc");
    let mut package = server_package(&local_pub, &worker, "A68K-2PZS-PC4H");
    package["code"] = serde_json::json!("B91M-4KPR-XZ2W");
    mount_admin_without_key(&server).await;
    mount_create(&server, worker, package).await;

    let err = workers_create_with_client(&client_for(&server), form)
        .await
        .unwrap_err();
    assert_eq!(err.code, "ENROLLMENT_INTEGRITY_ERROR");
}

#[tokio::test]
async fn test_workers_create_tamper_check_rejects_modified_descriptions() {
    let _guard = crate::keystore::KEYSTORE_TEST_MUTEX.lock().await;
    crate::keystore::init_test_vault();
    let server = MockServer::start().await;
    let local_pub = generate_and_save_master_keys().unwrap();
    let form = make_valid_form();
    let mut worker = created_worker_json(&form, "worker-tampered-1");
    worker["consent_descriptions"]["system_activity"] =
        serde_json::json!("Tampered description by attacker");
    mount_admin_without_key(&server).await;
    mount_create(
        &server,
        worker.clone(),
        server_package(&local_pub, &worker, "A68K-2PZS-PC4H"),
    )
    .await;

    let err = workers_create_with_client(&client_for(&server), form)
        .await
        .unwrap_err();
    assert_eq!(err.code, "ENROLLMENT_TAMPER_CHECK_FAILED");
}

#[tokio::test]
async fn test_server_key_mismatch_blocks_worker_creation() {
    let _guard = crate::keystore::KEYSTORE_TEST_MUTEX.lock().await;
    crate::keystore::init_test_vault();
    let server = MockServer::start().await;
    let _ = generate_and_save_master_keys().unwrap();
    Mock::given(method("GET"))
        .and(path("/admins/me"))
        .respond_with(
            ResponseTemplate::new(200).set_body_json(admin_me_json("Acme", Some(&"f".repeat(64)))),
        )
        .mount(&server)
        .await;

    let err = workers_create_with_client(&client_for(&server), make_valid_form())
        .await
        .unwrap_err();
    assert_eq!(err.code, "PUBLIC_KEY_MISMATCH");
}

#[tokio::test]
async fn test_workers_create_organization_missing_maps_reason() {
    let _guard = crate::keystore::KEYSTORE_TEST_MUTEX.lock().await;
    crate::keystore::init_test_vault();
    let server = MockServer::start().await;
    let _ = generate_and_save_master_keys().unwrap();
    mount_admin_without_key(&server).await;
    Mock::given(method("POST"))
        .and(path("/workers"))
        .respond_with(ResponseTemplate::new(409).set_body_json(serde_json::json!({
            "error": { "code": "CONFLICT", "message": "Organization name required",
                       "details": { "reason": "ORGANIZATION_NAME_MISSING" } }
        })))
        .mount(&server)
        .await;
    let err = workers_create_with_client(&client_for(&server), make_valid_form())
        .await
        .unwrap_err();
    assert_eq!(err.code, "CONFLICT");
    assert!(err.is("ORGANIZATION_NAME_MISSING"));
}

#[tokio::test]
async fn test_enrollment_view_code_not_logged() {
    let _guard_keystore = crate::keystore::KEYSTORE_TEST_MUTEX.lock().await;
    crate::keystore::init_test_vault();

    use std::sync::{Arc, Mutex};
    #[derive(Clone, Default)]
    struct LogCapture(Arc<Mutex<Vec<u8>>>);
    impl std::io::Write for LogCapture {
        fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
            self.0.lock().unwrap().extend_from_slice(buf);
            Ok(buf.len())
        }
        fn flush(&mut self) -> std::io::Result<()> {
            Ok(())
        }
    }

    let buffer = Arc::new(Mutex::new(Vec::new()));
    let capture = LogCapture(buffer.clone());
    let subscriber = tracing_subscriber::fmt()
        .with_writer(move || capture.clone())
        .finish();
    let _guard = tracing::subscriber::set_default(subscriber);

    let server = MockServer::start().await;
    let local_pub = generate_and_save_master_keys().unwrap();
    let form = make_valid_form();
    let secret_code = "SECR-99ET-9942";
    let worker = created_worker_json(&form, "01912345-6789-7abc-def0-123456789ddd");
    mount_admin_without_key(&server).await;
    mount_create(
        &server,
        worker.clone(),
        server_package(&local_pub, &worker, secret_code),
    )
    .await;

    let res = workers_create_with_client(&client_for(&server), form)
        .await
        .unwrap();
    assert_eq!(res.enrollment.code, secret_code);

    let logs = String::from_utf8(buffer.lock().unwrap().clone()).unwrap();
    assert!(logs.contains("Worker created and enrollment QR issued successfully"));
    assert!(
        !logs.contains(secret_code),
        "Enrollment code leaked into logs!"
    );
    assert!(
        !logs.contains("SECR99ET9942"),
        "Enrollment code leaked into logs!"
    );
}

#[tokio::test]
async fn test_enrollment_qr_cross_app_compatibility() {
    let _guard = crate::keystore::KEYSTORE_TEST_MUTEX.lock().await;
    crate::keystore::init_test_vault();
    let server = MockServer::start().await;
    let admin_pub = generate_and_save_master_keys().unwrap();
    let form = make_valid_form();
    let worker = created_worker_json(&form, "01912345-6789-7abc-def0-123456789eee");
    mount_admin_without_key(&server).await;
    mount_create(
        &server,
        worker.clone(),
        server_package(&admin_pub, &worker, "C74J-5MN8-9PQR"),
    )
    .await;

    let created = workers_create_with_client(&client_for(&server), form)
        .await
        .unwrap();

    // 1. Agent parses the canonical base64 QR payload
    let agent_parsed_qr = EnrollmentQr::parse_payload(&created.enrollment.qr_payload).unwrap();
    assert_eq!(agent_parsed_qr.code, "C74J-5MN8-9PQR");
    assert_eq!(agent_parsed_qr.api_url, API_URL);

    // 2. Agent receives EnrollResponse from server and constructs local EnrollmentManifest
    let agent_manifest = EnrollmentManifest::new(
        admin_pub.clone(),
        created.worker.consent_version,
        created.worker.requested_consent_flags,
        created.worker.consent_descriptions.clone(),
    )
    .unwrap();

    // 3. Verification succeeds
    assert!(verify_commitment(
        &agent_manifest,
        &agent_parsed_qr.commitment
    ));

    // 4. Verification fails if someone tampered with the manifest (e.g. key or flags)
    let tampered_manifest = EnrollmentManifest::new(
        admin_pub,
        created.worker.consent_version,
        ConsentFlags {
            location: true,
            ..created.worker.requested_consent_flags
        },
        created.worker.consent_descriptions,
    )
    .unwrap();
    assert!(!verify_commitment(
        &tampered_manifest,
        &agent_parsed_qr.commitment
    ));
}

#[tokio::test]
async fn test_workers_regenerate_parses_enrollment_shape_and_verifies() {
    let _guard = crate::keystore::KEYSTORE_TEST_MUTEX.lock().await;
    crate::keystore::init_test_vault();
    let server = MockServer::start().await;
    let local_pub = generate_and_save_master_keys().unwrap();
    let worker_id = "01912345-6789-7abc-def0-123456789fff";
    let worker = created_worker_json(&make_valid_form(), worker_id);
    Mock::given(method("POST"))
        .and(path(format!("/workers/{worker_id}/enrollment-token")))
        .and(wiremock::matchers::body_json(
            serde_json::json!({ "enrollment_ttl_hours": 48 }),
        ))
        .respond_with(ResponseTemplate::new(201).set_body_json(serde_json::json!({
            "data": { "enrollment": server_package(&local_pub, &worker, "B91M-4KPR-XZ2W") }
        })))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path(format!("/workers/{worker_id}")))
        .respond_with(
            ResponseTemplate::new(200).set_body_json(serde_json::json!({ "data": worker })),
        )
        .mount(&server)
        .await;
    let client = client_for(&server);

    let view = workers_regenerate_token_with_client(&client, worker_id, Some(48))
        .await
        .unwrap();
    assert_eq!(view.code, "B91M-4KPR-XZ2W");

    assert_eq!(
        workers_regenerate_token_with_client(&client, worker_id, Some(73))
            .await
            .unwrap_err()
            .code,
        "VALIDATION_ERROR"
    );
}

#[tokio::test]
async fn test_workers_regenerate_revoke_first_maps_hint() {
    let _guard = crate::keystore::KEYSTORE_TEST_MUTEX.lock().await;
    crate::keystore::init_test_vault();
    let server = MockServer::start().await;
    generate_and_save_master_keys().unwrap();
    Mock::given(method("POST"))
        .and(path("/workers/w-1/enrollment-token"))
        .respond_with(ResponseTemplate::new(409).set_body_json(serde_json::json!({
            "error": {
                "code": "CONFLICT", "message": "Worker already completed enrollment",
                "details": { "reason": "ENROLLMENT_ALREADY_COMPLETED", "hint": "REVOKE_FIRST", "status": "ACTIVE" }
            }
        })))
        .mount(&server)
        .await;
    let err = workers_regenerate_token_with_client(&client_for(&server), "w-1", None)
        .await
        .unwrap_err();
    assert!(err.is("ENROLLMENT_ALREADY_COMPLETED"));
    let details = err.details.unwrap();
    assert_eq!(details["hint"], "REVOKE_FIRST");
    assert_eq!(details["status"], "ACTIVE");
}

#[test]
fn test_validate_qr_api_url_rules() {
    assert!(validate_qr_api_url("https://api.example.cl/api/v1", false).is_ok());
    assert!(validate_qr_api_url("http://localhost:8080/api/v1", true).is_ok());
    assert!(validate_qr_api_url("http://localhost:8080/api/v1", false).is_err());
    assert!(validate_qr_api_url("https://user:pw@api.example.cl/api/v1", false).is_err());
    assert!(validate_qr_api_url("https://api.example.cl/api/v1#x", false).is_err());
    assert!(validate_qr_api_url("ftp://api.example.cl", true).is_err());
    assert!(validate_qr_api_url("https://", false).is_err());
}

#[tokio::test]
async fn test_workers_consent_records_parse_granular_evidence() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/workers/w-1/consent-records"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "data": [
                { "id": "r2", "worker_id": "w-1", "admin_id": "admin-1", "consent_version": 2,
                  "decision": "ACCEPTED",
                  "consent_flags": ConsentFlags { system_activity: true, network_activity: true, ..Default::default() },
                  "accepted_consent_flags": ConsentFlags { system_activity: true, ..Default::default() },
                  "consent_descriptions": ConsentDescriptions::default(), "manifest_hash": "ab".repeat(32),
                  "ip_address": "203.0.113.7", "user_agent": "telemetry-agent/0.3.0",
                  "app_version": "0.3.0", "created_at": "2026-09-30T10:00:00Z" },
                { "id": "r1", "worker_id": "w-1", "consent_version": 1, "decision": "NARROWED",
                  "accepted_consent_flags": null, "manifest_hash": null,
                  "ip_address": null, "user_agent": null, "created_at": "2026-09-29T10:00:00Z" }
            ],
            "pagination": { "total": 2, "page": 1, "per_page": 100, "total_pages": 1 }
        })))
        .mount(&server)
        .await;
    let records = workers_get_consent_records_with_client(&client_for(&server), "w-1")
        .await
        .unwrap();
    assert_eq!(records.len(), 2);
    let accepted = records[0].accepted_consent_flags.unwrap();
    assert!(accepted.system_activity && !accepted.network_activity);
    assert_eq!(records[0].app_version.as_deref(), Some("0.3.0"));
    assert!(records[1].manifest_hash.is_none());
}

#[test]
fn test_workers_work_hours_malformed_rejected() {
    for bad in ["25:99", "9", "09-00", "", "24:00"] {
        let err = validate_work_hours(bad, "18:00").unwrap_err();
        assert_eq!(err.code, "VALIDATION_ERROR", "accepted {bad:?}");
    }
    assert!(validate_work_hours("18:00", "09:00").is_err());
    assert!(validate_work_hours("09:00", "09:00").is_err());
    assert!(validate_work_hours("09:00", "18:00:00").is_ok());
}

#[test]
fn test_workers_work_hour_normalized_to_seconds() {
    assert_eq!(normalize_work_hour("08:30").unwrap(), "08:30:00");
    assert_eq!(normalize_work_hour(" 17:45:00 ").unwrap(), "17:45:00");
    assert!(normalize_work_hour("25:99").is_err());
}

#[test]
fn test_workers_timezone_iana_format_validated() {
    for ok in [
        "America/Santiago",
        "America/Argentina/Buenos_Aires",
        "Etc/GMT-3",
        "UTC",
    ] {
        assert!(validate_timezone(ok).is_ok(), "rejected {ok}");
    }
    for bad in [
        "",
        "Santiago",
        "Mars/Olympus",
        "America/",
        "America/San tiago",
        "GMT+3",
    ] {
        assert!(validate_timezone(bad).is_err(), "accepted {bad:?}");
    }
}

#[test]
fn test_workers_create_description_limit_counts_chars_not_bytes() {
    let mut form = make_valid_form();
    // 500 two-byte characters = 1000 bytes, still within the 500-char limit.
    form.consent_descriptions.system_activity = Some("é".repeat(500));
    assert!(form.validate().is_ok());
    form.consent_descriptions.system_activity = Some("é".repeat(501));
    assert!(form.validate().is_err());
}

#[test]
fn test_workers_create_ttl_out_of_range_rejected() {
    let mut form = make_valid_form();
    form.enrollment_ttl_hours = Some(0);
    assert!(form.validate().is_err());
    form.enrollment_ttl_hours = Some(73);
    assert!(form.validate().is_err());
    form.enrollment_ttl_hours = Some(72);
    assert!(form.validate().is_ok());
}

#[test]
fn test_workers_list_query_builds_encoded_filters() {
    let q = WorkerListQuery {
        page: Some(2),
        per_page: Some(500),
        search: Some("ana & josé".into()),
        role_type: Some("field".into()),
        status: Some("active".into()),
        is_active: Some(true),
        workplace_id: Some("01927d3b-65e1-7000-8000-0000000000b1".into()),
        work_mode: Some("remote".into()),
    };
    assert_eq!(
        q.to_endpoint().unwrap(),
        "/workers?page=2&per_page=100&search=ana%20%26%20jos%C3%A9&role_type=FIELD&status=ACTIVE&is_active=true&workplace_id=01927d3b-65e1-7000-8000-0000000000b1&work_mode=REMOTE"
    );
}

#[test]
fn test_workers_list_filters_validated_before_the_request() {
    for (workplace_id, work_mode) in [(Some("wp 1&x=1"), None), (None, Some("ANYWHERE"))] {
        let q = WorkerListQuery {
            workplace_id: workplace_id.map(str::to_string),
            work_mode: work_mode.map(str::to_string),
            ..Default::default()
        };
        assert_eq!(q.to_endpoint().unwrap_err().code, "VALIDATION_ERROR");
    }
    let blank = WorkerListQuery {
        workplace_id: Some("  ".into()),
        work_mode: Some(String::new()),
        ..Default::default()
    };
    assert_eq!(blank.to_endpoint().unwrap(), "/workers");
    // Uppercase UUIDs are normalized.
    let upper = WorkerListQuery {
        workplace_id: Some("01927D3B-65E1-7000-8000-0000000000B1".into()),
        ..Default::default()
    };
    assert_eq!(
        upper.to_endpoint().unwrap(),
        "/workers?workplace_id=01927d3b-65e1-7000-8000-0000000000b1"
    );
}

#[test]
fn test_workers_list_query_short_search_and_empty_omitted() {
    let q = WorkerListQuery {
        search: Some("a".into()),
        ..Default::default()
    };
    assert_eq!(q.to_endpoint().unwrap(), "/workers");
}

#[test]
fn test_workers_list_query_invalid_status_rejected() {
    let q = WorkerListQuery {
        status: Some("INACTIVE".into()),
        ..Default::default()
    };
    assert_eq!(q.to_endpoint().unwrap_err().code, "VALIDATION_ERROR");
}

#[test]
fn test_workers_update_body_contains_only_provided_fields() {
    let form = UpdateWorkerForm {
        name: Some("  Ana Díaz ".into()),
        job_title: Some("  Diseñadora ".into()),
        work_mode: Some(WorkMode::Remote),
        ..Default::default()
    };
    assert_eq!(
        form.to_body().unwrap(),
        serde_json::json!({
            "name": "Ana Díaz",
            "job_title": "Diseñadora",
            "work_mode": "REMOTE"
        })
    );
}

#[test]
fn test_workers_update_invalid_forms_rejected() {
    assert!(UpdateWorkerForm::default().to_body().is_err());
    let bad_run = UpdateWorkerForm {
        run: Some("12.345.678-0".into()),
        ..Default::default()
    };
    assert!(bad_run.to_body().is_err());
    let bad_email = UpdateWorkerForm {
        personal_email: Some("bad-email".into()),
        ..Default::default()
    };
    assert!(bad_email.to_body().is_err());
    let bad_role = UpdateWorkerForm {
        role_type: Some("MANAGER".into()),
        ..Default::default()
    };
    assert!(bad_role.to_body().is_err());
    let blank_name = UpdateWorkerForm {
        name: Some("   ".into()),
        ..Default::default()
    };
    assert!(blank_name.to_body().is_err());
}

fn worker_json(name: &str) -> serde_json::Value {
    serde_json::json!({
        "id": "w-1", "admin_id": "admin-1", "email": "ana@acme.cl", "name": name,
        "personal_email": "ana@acme.cl", "run": "12.345.678-5", "job_title": "Analista",
        "workplace": { "id": "wp-1", "name": "Casa matriz", "address": null },
        "work_mode": "ON_SITE", "art22_exempt": false, "schedule": null,
        "telemetry_status": "NOT_REQUESTED", "terms_accepted_version": null,
        "warnings": null,
        "device_identifier": null, "device_info": null,
        "role_type": "OFFICE", "is_active": true, "status": "ACTIVE",
        "status_changed_at": null,
        "consent_flags": ConsentFlags::default(),
        "requested_consent_flags": ConsentFlags::default(),
        "consent_descriptions": ConsentDescriptions::default(),
        "consent_version": 1, "accepted_consent_version": 1,
        "consent_accepted_at": null, "enrollment_completed_at": null,
        "enrollment_expires_at": null,
        "work_hours_start": "08:00:00", "work_hours_end": "17:00:00",
        "timezone": "America/Santiago",
        "created_at": "2026-09-28T00:00:00Z", "updated_at": "2026-09-29T00:00:00Z"
    })
}

#[tokio::test]
async fn test_workers_update_sends_put_and_returns_worker() {
    let server = MockServer::start().await;
    Mock::given(method("PUT"))
        .and(path("/workers/w-1"))
        .and(wiremock::matchers::body_json(
            serde_json::json!({ "name": "Ana Díaz" }),
        ))
        .respond_with(
            ResponseTemplate::new(200)
                .set_body_json(serde_json::json!({ "data": worker_json("Ana Díaz") })),
        )
        .expect(1)
        .mount(&server)
        .await;

    let client = AdminApiClient::new(server.uri());
    client.set_access_token_for_test(Some("tok".into()));
    let form = UpdateWorkerForm {
        name: Some("Ana Díaz".into()),
        ..Default::default()
    };
    let updated = workers_update_with_client(&client, "w-1", form)
        .await
        .unwrap();
    assert_eq!(updated.name, "Ana Díaz");
}

#[tokio::test]
async fn test_workers_update_surfaces_server_reason() {
    let server = MockServer::start().await;
    Mock::given(method("PUT"))
        .and(path("/workers/w-1"))
        .respond_with(ResponseTemplate::new(400).set_body_json(serde_json::json!({
            "error": {
                "code": "VALIDATION_ERROR",
                "message": "location requires FIELD",
                "details": { "reason": "LOCATION_REQUIRES_FIELD" }
            }
        })))
        .mount(&server)
        .await;

    let client = AdminApiClient::new(server.uri());
    client.set_access_token_for_test(Some("tok".into()));
    let form = UpdateWorkerForm {
        role_type: Some("OFFICE".into()),
        ..Default::default()
    };
    let err = workers_update_with_client(&client, "w-1", form)
        .await
        .unwrap_err();
    assert_eq!(err.code, "VALIDATION_ERROR");
    assert!(err.is("LOCATION_REQUIRES_FIELD"));
    assert_eq!(err.message, "location requires FIELD");
}

#[tokio::test]
async fn test_workers_delete_sends_soft_delete() {
    let server = MockServer::start().await;
    Mock::given(method("DELETE"))
        .and(path("/workers/w-1"))
        .respond_with(ResponseTemplate::new(204))
        .expect(1)
        .mount(&server)
        .await;

    let client = AdminApiClient::new(server.uri());
    client.set_access_token_for_test(Some("tok".into()));
    workers_delete_with_client(&client, "w-1").await.unwrap();
}

#[tokio::test]
async fn test_workers_set_status_rejects_paused_locally() {
    let client = AdminApiClient::new("http://127.0.0.1:9".into());
    let err = workers_set_status_with_client(&client, "w-1", "PAUSED", None)
        .await
        .unwrap_err();
    assert_eq!(err.code, "VALIDATION_ERROR");
    assert!(err.message.contains("REVOKED"));

    let err_active = workers_set_status_with_client(&client, "w-1", "ACTIVE", None)
        .await
        .unwrap_err();
    assert_eq!(err_active.code, "VALIDATION_ERROR");
}

#[tokio::test]
async fn test_workers_set_status_sends_revoked_body() {
    let server = MockServer::start().await;
    Mock::given(method("PATCH"))
        .and(path("/workers/w-1/status"))
        .and(wiremock::matchers::body_json(
            serde_json::json!({ "status": "REVOKED", "reason": "Término de contrato" }),
        ))
        .respond_with(
            ResponseTemplate::new(200)
                .set_body_json(serde_json::json!({ "data": worker_json("Ana") })),
        )
        .expect(1)
        .mount(&server)
        .await;

    let client = AdminApiClient::new(server.uri());
    client.set_access_token_for_test(Some("tok".into()));
    workers_set_status_with_client(
        &client,
        "w-1",
        "revoked",
        Some("Término de contrato".into()),
    )
    .await
    .unwrap();
}

fn revoked_worker_json(until: Option<&str>) -> serde_json::Value {
    let mut w = worker_json("Ana");
    w["status"] = serde_json::json!("REVOKED");
    w["is_active"] = serde_json::json!(false);
    w["portal_access_until"] = serde_json::json!(until);
    w
}

#[test]
fn test_worker_response_portal_access_until_is_optional() {
    let without: WorkerResponse = serde_json::from_value(worker_json("Ana")).unwrap();
    assert_eq!(without.portal_access_until, None);
    let with: WorkerResponse =
        serde_json::from_value(revoked_worker_json(Some("2027-01-19T15:00:00Z"))).unwrap();
    assert_eq!(
        with.portal_access_until.as_deref(),
        Some("2027-01-19T15:00:00Z")
    );
}

#[tokio::test]
async fn test_workers_grant_portal_access_posts_normalized_email() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/workers/w-1/portal-access"))
        .and(wiremock::matchers::header("authorization", "Bearer tok"))
        .and(wiremock::matchers::body_json(
            serde_json::json!({ "email": "ex.ana@correo.cl" }),
        ))
        .respond_with(ResponseTemplate::new(200).set_body_json(
            serde_json::json!({ "data": revoked_worker_json(Some("2027-01-19T15:00:00Z")) }),
        ))
        .expect(1)
        .mount(&server)
        .await;

    let client = AdminApiClient::new(server.uri());
    client.set_access_token_for_test(Some("tok".into()));
    let worker = workers_grant_portal_access_with_client(&client, "w-1", "  Ex.Ana@Correo.CL ")
        .await
        .unwrap();
    assert_eq!(worker.status, WorkerStatus::Revoked);
    assert_eq!(
        worker.portal_access_until.as_deref(),
        Some("2027-01-19T15:00:00Z")
    );
}

#[tokio::test]
async fn test_workers_grant_portal_access_rejects_bad_input_locally() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .respond_with(ResponseTemplate::new(200))
        .expect(0)
        .mount(&server)
        .await;
    let client = AdminApiClient::new(server.uri());
    client.set_access_token_for_test(Some("tok".into()));

    for bad in [
        "",
        "sin-arroba",
        "a@b",
        "con espacio@correo.cl",
        "a@@correo.cl",
    ] {
        let err = workers_grant_portal_access_with_client(&client, "w-1", bad)
            .await
            .unwrap_err();
        assert_eq!(err.code, "VALIDATION_ERROR", "{bad}");
    }
    let err = workers_grant_portal_access_with_client(&client, "../admins", "a@correo.cl")
        .await
        .unwrap_err();
    assert_eq!(err.code, "VALIDATION_ERROR");
    let err = workers_revoke_portal_access_with_client(&client, "w 1")
        .await
        .unwrap_err();
    assert_eq!(err.code, "VALIDATION_ERROR");
}

#[tokio::test]
async fn test_workers_grant_portal_access_maps_api_errors() {
    let cases = [
        (400, "VALIDATION_ERROR", "Worker is not REVOKED"),
        (404, "NOT_FOUND", "Worker not found"),
        (409, "CONFLICT", "Email already in use"),
    ];
    for (status, code, message) in cases {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/workers/w-1/portal-access"))
            .respond_with(
                ResponseTemplate::new(status).set_body_json(serde_json::json!({
                    "error": { "code": code, "message": message }
                })),
            )
            .expect(1)
            .mount(&server)
            .await;
        let client = AdminApiClient::new(server.uri());
        client.set_access_token_for_test(Some("tok".into()));
        let err = workers_grant_portal_access_with_client(&client, "w-1", "ex@correo.cl")
            .await
            .unwrap_err();
        assert_eq!(err.code, code);
        assert_eq!(err.message, message);
    }
}

#[tokio::test]
async fn test_workers_revoke_portal_access_sends_delete() {
    let server = MockServer::start().await;
    Mock::given(method("DELETE"))
        .and(path("/workers/w-1/portal-access"))
        .and(wiremock::matchers::header("authorization", "Bearer tok"))
        .respond_with(ResponseTemplate::new(204))
        .expect(1)
        .mount(&server)
        .await;

    let client = AdminApiClient::new(server.uri());
    client.set_access_token_for_test(Some("tok".into()));
    workers_revoke_portal_access_with_client(&client, "w-1")
        .await
        .unwrap();
}

#[tokio::test]
async fn test_workers_revoke_portal_access_maps_not_found() {
    let server = MockServer::start().await;
    Mock::given(method("DELETE"))
        .and(path("/workers/w-9/portal-access"))
        .respond_with(ResponseTemplate::new(404).set_body_json(serde_json::json!({
            "error": { "code": "NOT_FOUND", "message": "Worker not found" }
        })))
        .expect(1)
        .mount(&server)
        .await;

    let client = AdminApiClient::new(server.uri());
    client.set_access_token_for_test(Some("tok".into()));
    let err = workers_revoke_portal_access_with_client(&client, "w-9")
        .await
        .unwrap_err();
    assert_eq!(err.code, "NOT_FOUND");
}

#[tokio::test]
async fn test_workers_set_telemetry_status_patch_json() {
    let server = MockServer::start().await;
    Mock::given(method("PATCH"))
        .and(path("/workers/w-1/telemetry-status"))
        .and(wiremock::matchers::body_json(
            serde_json::json!({ "status": "PAUSED", "reason": "Licencia médica" }),
        ))
        .respond_with(
            ResponseTemplate::new(200)
                .set_body_json(serde_json::json!({ "data": worker_json("Ana") })),
        )
        .expect(1)
        .mount(&server)
        .await;

    let client = AdminApiClient::new(server.uri());
    client.set_access_token_for_test(Some("tok".into()));
    let updated = workers_set_telemetry_status_with_client(
        &client,
        "w-1",
        "PAUSED",
        Some("Licencia médica".into()),
    )
    .await
    .unwrap();
    assert_eq!(updated.name, "Ana");
}

#[tokio::test]
async fn test_workers_update_schedule_put_json() {
    let server = MockServer::start().await;
    let schedule_input = make_valid_schedule();
    Mock::given(method("GET"))
        .and(path("/workers/w-1"))
        .respond_with(
            ResponseTemplate::new(200)
                .set_body_json(serde_json::json!({ "data": worker_json("Ana") })),
        )
        .expect(1)
        .mount(&server)
        .await;

    Mock::given(method("PUT"))
        .and(path("/workers/w-1/schedule"))
        .and(wiremock::matchers::body_json(
            serde_json::to_value(&schedule_input).unwrap(),
        ))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "data": {
                "schedule": {
                    "id": "sched-2",
                    "journey_type": "FIXED",
                    "days": schedule_input.days,
                    "break_counts_as_work": false,
                    "disconnection": null,
                    "location_at_mark": false,
                    "effective_from": "2026-10-14",
                    "requested_by": "EMPLOYER",
                    "note": null,
                    "created_at": "2026-10-02T10:00:00Z",
                    "warnings": ["WEEKLY_MAX_EXCEEDED"]
                },
                "warnings": ["WEEKLY_MAX_EXCEEDED"]
            }
        })))
        .expect(1)
        .mount(&server)
        .await;

    let client = AdminApiClient::new(server.uri());
    client.set_access_token_for_test(Some("tok".into()));
    let res = workers_update_schedule_with_client(&client, "w-1", schedule_input)
        .await
        .unwrap();
    assert_eq!(res.warnings, vec!["WEEKLY_MAX_EXCEEDED".to_string()]);
}

#[tokio::test]
async fn test_workers_create_v3_exact_body() {
    let _guard = crate::keystore::KEYSTORE_TEST_MUTEX.lock().await;
    crate::keystore::init_test_vault();
    let server = MockServer::start().await;
    let local_pub = generate_and_save_master_keys().unwrap();
    mount_admin_without_key(&server).await;

    let form = make_valid_form();
    let worker_val = created_worker_json(&form, "worker-v3-1");

    let expected_body = serde_json::json!({
        "name": "Pedro Morales",
        "email": "pedro@acme.cl",
        "personal_email": "pedro@acme.cl",
        "run": "12.345.678-5",
        "job_title": "Técnico",
        "workplace_id": "wp-1",
        "work_mode": "ON_SITE",
        "art22_exempt": false,
        "role_type": "FIELD",
        "consent_flags": form.consent_flags,
        "consent_descriptions": form.normalized_descriptions(),
        "enrollment_ttl_hours": 24,
        "timezone": "America/Santiago",
        "schedule": serde_json::to_value(form.schedule.as_ref().unwrap()).unwrap(),
    });

    Mock::given(method("POST"))
        .and(path("/workers"))
        .and(wiremock::matchers::body_json(expected_body))
        .respond_with(ResponseTemplate::new(201).set_body_json(serde_json::json!({
            "data": {
                "worker": worker_val.clone(),
                "enrollment": server_package(&local_pub, &worker_val, "A68K-2PZS-PC4H"),
            }
        })))
        .expect(1)
        .mount(&server)
        .await;

    let created = workers_create_with_client(&client_for(&server), form)
        .await
        .expect("workers_create failed");
    assert_eq!(created.worker.run, "12.345.678-5");
    assert_eq!(created.worker.job_title, "Técnico");
}

#[test]
fn test_workers_create_v3_screenshots_remote_rejected_client_side() {
    let mut form = make_valid_form();
    form.work_mode = WorkMode::Remote;
    form.consent_flags.productivity_screenshots = true;
    form.consent_descriptions.productivity_screenshots = Some("Capturas periódicas".into());
    if let Some(s) = form.schedule.as_mut() {
        s.disconnection = Some(DisconnectionWindow {
            start: "20:00".into(),
            end: "08:00".into(),
        });
    }
    let err = form.validate().unwrap_err();
    assert_eq!(err.code, "SCREENSHOTS_NOT_ALLOWED_REMOTE");

    form.work_mode = WorkMode::Hybrid;
    let err_hybrid = form.validate().unwrap_err();
    assert_eq!(err_hybrid.code, "SCREENSHOTS_NOT_ALLOWED_REMOTE");
}

#[test]
fn test_workers_create_v3_location_cause_required_client_side() {
    let mut form = make_valid_form();
    form.role_type = "FIELD".into();
    form.consent_flags.location = true;
    form.consent_descriptions.location = Some("Ubicación en terreno".into());
    form.location_cause = None;

    let err = form.validate().unwrap_err();
    assert_eq!(err.code, "LOCATION_CAUSE_REQUIRED");

    form.location_cause = Some("Corta".into());
    let err_short = form.validate().unwrap_err();
    assert_eq!(err_short.code, "LOCATION_CAUSE_REQUIRED");

    form.location_cause = Some("Causa de seguridad vial en rutas interurbanas de reparto".into());
    assert!(form.validate().is_ok());
}

#[tokio::test]
async fn test_workers_create_v3_employer_profile_missing_surfaces_api_error() {
    let _guard = crate::keystore::KEYSTORE_TEST_MUTEX.lock().await;
    crate::keystore::init_test_vault();
    let server = MockServer::start().await;
    let _ = generate_and_save_master_keys().unwrap();
    mount_admin_without_key(&server).await;
    Mock::given(method("POST"))
        .and(path("/workers"))
        .respond_with(ResponseTemplate::new(409).set_body_json(serde_json::json!({
            "error": {
                "code": "CONFLICT",
                "message": "Employer profile required",
                "details": { "reason": "EMPLOYER_PROFILE_MISSING" }
            }
        })))
        .mount(&server)
        .await;

    let err = workers_create_with_client(&client_for(&server), make_valid_form())
        .await
        .unwrap_err();
    assert_eq!(err.code, "CONFLICT");
    assert!(err.is("EMPLOYER_PROFILE_MISSING"));
}

#[tokio::test]
async fn test_workers_create_v3_schedule_warnings_collected() {
    let _guard = crate::keystore::KEYSTORE_TEST_MUTEX.lock().await;
    crate::keystore::init_test_vault();
    let server = MockServer::start().await;
    let local_pub = generate_and_save_master_keys().unwrap();
    mount_admin_without_key(&server).await;

    let form = make_valid_form();
    let worker_val = created_worker_json(&form, "worker-warn-1");

    Mock::given(method("POST"))
        .and(path("/workers"))
        .respond_with(ResponseTemplate::new(201).set_body_json(serde_json::json!({
            "data": {
                "worker": worker_val.clone(),
                "enrollment": server_package(&local_pub, &worker_val, "A68K-2PZS-PC4H"),
                "warnings": ["DAILY_MAX_EXCEEDED", "WEEKLY_MAX_EXCEEDED"]
            }
        })))
        .mount(&server)
        .await;

    let created = workers_create_with_client(&client_for(&server), form)
        .await
        .expect("workers_create failed");
    assert_eq!(
        created.warnings,
        vec![
            "DAILY_MAX_EXCEEDED".to_string(),
            "WEEKLY_MAX_EXCEEDED".to_string()
        ]
    );
}

#[tokio::test]
async fn test_workers_consent_config_missing_description_rejected() {
    let client = AdminApiClient::new("http://127.0.0.1:9".into());
    let flags = ConsentFlags {
        file_activity: true,
        ..Default::default()
    };
    let err = workers_update_consent_config_with_client(
        &client,
        "w-1",
        flags,
        ConsentDescriptions::default(),
    )
    .await
    .unwrap_err();
    assert_eq!(err.code, "VALIDATION_ERROR");
}

#[tokio::test]
async fn test_workers_consent_config_drops_disabled_descriptions() {
    let flags = ConsentFlags {
        system_activity: true,
        ..Default::default()
    };
    let desc = ConsentDescriptions {
        system_activity: Some("Aplicaciones en uso en horario".into()),
        network_activity: Some("Texto de una categoría desactivada".into()),
        ..Default::default()
    };
    let mut expected_desc = desc.clone();
    expected_desc.retain_enabled(&flags);

    let server = MockServer::start().await;
    Mock::given(method("PUT"))
        .and(path("/workers/w-1/consent-config"))
        .and(wiremock::matchers::body_json(serde_json::json!({
            "consent_flags": flags,
            "consent_descriptions": expected_desc,
        })))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "data": {
                "consent_version": 2,
                "requires_worker_acceptance": true,
                "worker": worker_json("Ana")
            }
        })))
        .expect(1)
        .mount(&server)
        .await;

    let client = AdminApiClient::new(server.uri());
    client.set_access_token_for_test(Some("tok".into()));
    let resp = workers_update_consent_config_with_client(&client, "w-1", flags, desc)
        .await
        .unwrap();
    assert_eq!(resp.consent_version, 2);
    assert!(resp.requires_worker_acceptance);
}

fn worker_at(id: &str, workplace: Option<&str>, mode: &str) -> serde_json::Value {
    let mut w = worker_json("Ana");
    w["id"] = serde_json::json!(id);
    w["workplace"] = match workplace {
        Some(wp) => serde_json::json!({ "id": wp, "name": "Lugar", "address": null }),
        None => serde_json::Value::Null,
    };
    w["work_mode"] = serde_json::json!(mode);
    w
}

#[tokio::test]
async fn test_workers_list_sends_workplace_and_mode_to_the_api() {
    const WP_A: &str = "01927d3b-65e1-7000-8000-0000000000b1";
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/workers"))
        .and(query_param("page", "1"))
        .and(query_param("per_page", "1"))
        .and(query_param("status", "ACTIVE"))
        .and(query_param("workplace_id", WP_A))
        .and(query_param("work_mode", "REMOTE"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "data": [worker_at("w1", Some(WP_A), "REMOTE")],
            "pagination": { "total": 2, "page": 1, "per_page": 1, "total_pages": 2 }
        })))
        .expect(1)
        .mount(&server)
        .await;

    let query = WorkerListQuery {
        page: Some(1),
        per_page: Some(1),
        status: Some("ACTIVE".into()),
        workplace_id: Some(WP_A.to_uppercase()),
        work_mode: Some("remote".into()),
        ..Default::default()
    };
    let resp = workers_list_with_client(&client_for(&server), Some(query))
        .await
        .unwrap();
    assert_eq!(resp.data.len(), 1);
    assert_eq!(resp.data[0].id, "w1");
    assert_eq!(
        resp.pagination.map(|p| (p.total, p.total_pages)),
        Some((2, 2))
    );
    // One request: the API filters and paginates (no client-side page walking).
    assert_eq!(
        server.received_requests().await.unwrap_or_default().len(),
        1
    );
}

#[tokio::test]
async fn test_workers_list_invalid_filter_never_reaches_the_api() {
    let server = MockServer::start().await;
    let query = WorkerListQuery {
        workplace_id: Some("../admins".into()),
        ..Default::default()
    };
    let err = workers_list_with_client(&client_for(&server), Some(query))
        .await
        .unwrap_err();
    assert_eq!(err.code, "VALIDATION_ERROR");
    assert!(server
        .received_requests()
        .await
        .unwrap_or_default()
        .is_empty());
}

#[tokio::test]
async fn test_workers_telemetry_health_success_and_envelope() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/workers/telemetry-health"))
        .and(wiremock::matchers::header("authorization", "Bearer tok"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "data": {
                "generated_at": "2026-10-31T22:00:00Z",
                "stale_hours": 24,
                "since_days": 7,
                "active_without_data": {
                    "total": 2,
                    "workers": [
                        {
                            "id": "01927d3b-65e1-7000-8000-000000000001",
                            "name": "Ana Díaz",
                            "last_telemetry_at": "2026-10-30T10:00:00Z",
                            "active_since": "2026-10-20T08:00:00Z"
                        },
                        {
                            "id": "01927d3b-65e1-7000-8000-000000000002",
                            "name": "Bernardo O'Higgins",
                            "last_telemetry_at": null,
                            "active_since": "2026-10-22T09:00:00Z"
                        }
                    ]
                },
                "recent_rejections": {
                    "total": 1,
                    "workers": [
                        {
                            "id": "01927d3b-65e1-7000-8000-000000000003",
                            "name": "Carlos Valenzuela",
                            "decision": "REJECTED",
                            "decided_at": "2026-10-25T14:30:00Z",
                            "consent_version": 3
                        }
                    ]
                }
            }
        })))
        .expect(1)
        .mount(&server)
        .await;

    let client = client_for(&server);
    let resp = workers_telemetry_health_with_client(&client, None)
        .await
        .unwrap();

    assert_eq!(resp.generated_at, "2026-10-31T22:00:00Z");
    assert_eq!(resp.stale_hours, 24);
    assert_eq!(resp.since_days, 7);
    assert_eq!(resp.active_without_data.total, 2);
    assert_eq!(resp.active_without_data.workers.len(), 2);
    assert_eq!(resp.active_without_data.workers[0].name, "Ana Díaz");
    assert_eq!(
        resp.active_without_data.workers[0]
            .last_telemetry_at
            .as_deref(),
        Some("2026-10-30T10:00:00Z")
    );
    assert_eq!(resp.active_without_data.workers[1].last_telemetry_at, None);
    assert_eq!(resp.recent_rejections.total, 1);
    assert_eq!(resp.recent_rejections.workers.len(), 1);
    assert_eq!(
        resp.recent_rejections.workers[0].decision,
        ConsentRejectionDecision::Rejected
    );
    assert_eq!(resp.recent_rejections.workers[0].consent_version, 3);
}

#[tokio::test]
async fn test_workers_telemetry_health_query_parameters() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/workers/telemetry-health"))
        .and(query_param("stale_hours", "48"))
        .and(query_param("since_days", "14"))
        .and(query_param("limit", "25"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "data": {
                "generated_at": "2026-10-31T22:00:00Z",
                "stale_hours": 48,
                "since_days": 14,
                "active_without_data": { "total": 0, "workers": [] },
                "recent_rejections": { "total": 0, "workers": [] }
            }
        })))
        .expect(1)
        .mount(&server)
        .await;

    let client = client_for(&server);
    let q = TelemetryHealthQuery {
        stale_hours: Some(48),
        since_days: Some(14),
        limit: Some(25),
    };
    let resp = workers_telemetry_health_with_client(&client, Some(q))
        .await
        .unwrap();
    assert_eq!(resp.stale_hours, 48);
    assert_eq!(resp.since_days, 14);
}

#[test]
fn test_workers_telemetry_health_query_validation() {
    for bad_hours in [0, 169] {
        let q = TelemetryHealthQuery {
            stale_hours: Some(bad_hours),
            ..Default::default()
        };
        assert_eq!(q.to_endpoint().unwrap_err().code, "VALIDATION_ERROR");
    }
    for bad_days in [0, 91] {
        let q = TelemetryHealthQuery {
            since_days: Some(bad_days),
            ..Default::default()
        };
        assert_eq!(q.to_endpoint().unwrap_err().code, "VALIDATION_ERROR");
    }
    for bad_limit in [0, 201] {
        let q = TelemetryHealthQuery {
            limit: Some(bad_limit),
            ..Default::default()
        };
        assert_eq!(q.to_endpoint().unwrap_err().code, "VALIDATION_ERROR");
    }

    let valid = TelemetryHealthQuery {
        stale_hours: Some(24),
        since_days: Some(7),
        limit: Some(50),
    };
    assert_eq!(
        valid.to_endpoint().unwrap(),
        "/workers/telemetry-health?stale_hours=24&since_days=7&limit=50"
    );
}

#[tokio::test]
async fn test_workers_telemetry_health_extra_fields_tolerated() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/workers/telemetry-health"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "data": {
                "generated_at": "2026-10-31T22:00:00Z",
                "stale_hours": 24,
                "since_days": 7,
                "unknown_server_meta": { "server_build": "v3.5.1" },
                "active_without_data": {
                    "total": 1,
                    "extra_summary_key": true,
                    "workers": [
                        {
                            "id": "01927d3b-65e1-7000-8000-000000000001",
                            "name": "Ana Díaz",
                            "last_telemetry_at": null,
                            "active_since": "2026-10-20T08:00:00Z",
                            "unknown_worker_flag": "ignored"
                        }
                    ]
                },
                "recent_rejections": {
                    "total": 1,
                    "workers": [
                        {
                            "id": "01927d3b-65e1-7000-8000-000000000002",
                            "name": "Diego Portales",
                            "decision": "WITHDRAWN",
                            "decided_at": "2026-10-26T12:00:00Z",
                            "consent_version": 2,
                            "extra_details": [1, 2, 3]
                        }
                    ]
                }
            }
        })))
        .expect(1)
        .mount(&server)
        .await;

    let client = client_for(&server);
    let resp = workers_telemetry_health_with_client(&client, None)
        .await
        .unwrap();
    assert_eq!(resp.active_without_data.workers.len(), 1);
    assert_eq!(
        resp.recent_rejections.workers[0].decision,
        ConsentRejectionDecision::Withdrawn
    );
}

#[tokio::test]
async fn test_workers_telemetry_health_maps_401() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/workers/telemetry-health"))
        .respond_with(ResponseTemplate::new(401).set_body_json(serde_json::json!({
            "error": {
                "code": "UNAUTHORIZED",
                "message": "Device revoked",
                "details": { "reason": "DEVICE_REVOKED" }
            }
        })))
        .expect(1)
        .mount(&server)
        .await;

    let client = client_for(&server);
    let err = workers_telemetry_health_with_client(&client, None)
        .await
        .unwrap_err();
    assert_eq!(err.code, "UNAUTHORIZED");
    assert!(err.is("DEVICE_REVOKED"));
}

#[tokio::test]
async fn test_workers_telemetry_health_maps_403() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/workers/telemetry-health"))
        .respond_with(ResponseTemplate::new(403).set_body_json(serde_json::json!({
            "error": {
                "code": "FORBIDDEN",
                "message": "Terms not accepted",
                "details": { "reason": "TERMS_NOT_ACCEPTED" }
            }
        })))
        .expect(1)
        .mount(&server)
        .await;

    let client = client_for(&server);
    let err = workers_telemetry_health_with_client(&client, None)
        .await
        .unwrap_err();
    assert_eq!(err.code, "FORBIDDEN");
    assert!(err.is("TERMS_NOT_ACCEPTED"));
}

#[tokio::test]
async fn test_workers_telemetry_health_maps_400() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/workers/telemetry-health"))
        .respond_with(ResponseTemplate::new(400).set_body_json(serde_json::json!({
            "error": {
                "code": "VALIDATION_ERROR",
                "message": "stale_hours out of range",
                "details": { "reason": "OUT_OF_RANGE" }
            }
        })))
        .expect(1)
        .mount(&server)
        .await;

    let client = client_for(&server);
    let err = workers_telemetry_health_with_client(&client, None)
        .await
        .unwrap_err();
    assert_eq!(err.code, "VALIDATION_ERROR");
    assert!(err.is("OUT_OF_RANGE"));
}
