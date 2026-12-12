//! Worker management (TASK-ADMIN-03, TASK-ADMIN-08, TASK-ADMIN-09).
//!
//! Enrollment packages from the API (`POST /workers`, `POST /workers/:id/enrollment-token`)
//! are shown only after the admin app recomputes the commitment with its **local** key and
//! checks the server's commitment, safety code and `qr_payload` (SEC-07, RF-ADMIN-09-1).
//!
//! Split by subdomain (PORT-06): DTOs in `types`, field checks in `validation`, the agreed schedule in
//! `schedule`, package verification and code regeneration in `enrollment`, former-worker portal access in
//! `portal` and telemetry health in `health`. Every item is re-exported here, so `commands::workers::*`
//! paths and the `#[tauri::command]` names are unchanged.

use super::keys::{ensure_server_key_with_client, get_admin_public_key};
use super::CommandError;
use crate::client::{get_api_client, AdminApiClient, CollectionResponse};
use percent_encoding::{utf8_percent_encode, AsciiSet, NON_ALPHANUMERIC};
use serde::{Deserialize, Serialize};
use subtle::ConstantTimeEq;
use telemetry_crypto_core::enrollment::{
    manifest_commitment, safety_code, EnrollmentManifest, EnrollmentQr,
};
use telemetry_crypto_core::jurisdiction::{active_labour_rules, Jurisdiction, NationalId};
use telemetry_crypto_core::{ConsentDescriptions, ConsentFlags};

mod enrollment;
mod health;
mod portal;
mod schedule;
mod types;
mod validation;

pub use enrollment::*;
pub use health::*;
pub use portal::*;
pub use schedule::*;
pub use types::*;
pub use validation::*;

pub async fn workers_list_with_client(
    client: &AdminApiClient,
    query: Option<WorkerListQuery>,
) -> Result<CollectionResponse<WorkerResponse>, CommandError> {
    let endpoint = query.unwrap_or_default().to_endpoint()?;
    Ok(client.get_collection(&endpoint).await?)
}

#[tauri::command]
pub async fn workers_list(
    query: Option<WorkerListQuery>,
) -> Result<CollectionResponse<WorkerResponse>, CommandError> {
    workers_list_with_client(get_api_client(), query).await
}

pub async fn workers_get_with_client(
    client: &AdminApiClient,
    id: &str,
) -> Result<WorkerResponse, CommandError> {
    validate_worker_id(id)?;
    Ok(client.get_json(&format!("/workers/{id}")).await?)
}

#[tauri::command]
pub async fn workers_get(id: String) -> Result<WorkerResponse, CommandError> {
    workers_get_with_client(get_api_client(), &id).await
}

#[tauri::command]
pub async fn workers_create(form: CreateWorkerForm) -> Result<CreatedWorker, CommandError> {
    workers_create_with_client(get_api_client(), form).await
}

pub async fn workers_create_with_client(
    client: &AdminApiClient,
    form: CreateWorkerForm,
) -> Result<CreatedWorker, CommandError> {
    let canonical_run = form.validate()?;

    // RF-ADMIN-08-1: the server must hold our local key (registered now if
    // missing) before it accepts workers; a different key blocks creation (K2).
    let admin_pub = ensure_server_key_with_client(client).await?;

    // Contract v3 §11: `work_hours_*` are derived by the server from the schedule, so the
    // app never sends (nor invents) them. An art. 22 exempt worker carries no schedule.
    let mut body = serde_json::json!({
        "name": form.name.trim(),
        "email": form.personal_email.trim(),
        "personal_email": form.personal_email.trim(),
        "run": canonical_run,
        "job_title": form.job_title.trim(),
        "workplace_id": form.workplace_id.trim(),
        "work_mode": form.work_mode,
        "art22_exempt": form.art22_exempt,
        "role_type": validate_role(&form.role_type)?,
        "consent_flags": form.consent_flags,
        "consent_descriptions": form.normalized_descriptions(),
        "enrollment_ttl_hours": validate_ttl(form.enrollment_ttl_hours)?,
    });

    if let Some(obj) = body.as_object_mut() {
        if let (false, Some(sched)) = (form.art22_exempt, &form.schedule) {
            obj.insert(
                "schedule".to_string(),
                serde_json::to_value(sched)
                    .map_err(|e| CommandError::new("SERIALIZATION_ERROR", e.to_string()))?,
            );
        }
        if form.consent_flags.location {
            obj.insert(
                "location_cause".to_string(),
                serde_json::Value::String(
                    form.location_cause
                        .as_deref()
                        .unwrap_or("")
                        .trim()
                        .to_string(),
                ),
            );
        }
        if let Some(tz) = &form.timezone {
            if !tz.trim().is_empty() {
                obj.insert(
                    "timezone".to_string(),
                    serde_json::Value::String(tz.trim().to_string()),
                );
            }
        }
    }

    let created: CreateWorkerApiResponse = client.post_json("/workers", &body).await?;

    // Tamper check (RF-3.1): compare server response with request
    ensure_matches_request(&form, &created.worker)?;
    let view = verify_enrollment_package(
        &admin_pub,
        &created.worker,
        &created.enrollment,
        cfg!(debug_assertions),
    )?;

    tracing::info!(
        worker_id = %created.worker.id,
        commitment = %&view.commitment[..8],
        "Worker created and enrollment QR issued successfully"
    );

    let mut warnings = created.warnings;
    if let Some(w) = &created.worker.warnings {
        for warning in w {
            if !warnings.contains(warning) {
                warnings.push(warning.clone());
            }
        }
    }
    if let Some(sched) = &created.worker.schedule {
        if let Some(w) = &sched.warnings {
            for warning in w {
                if !warnings.contains(warning) {
                    warnings.push(warning.clone());
                }
            }
        }
    }

    Ok(CreatedWorker {
        worker: created.worker,
        enrollment: view,
        warnings,
    })
}

const MAX_REASON_CHARS: usize = 500;

#[tauri::command]
pub async fn workers_set_status(
    id: String,
    status: String,
    reason: Option<String>,
) -> Result<WorkerResponse, CommandError> {
    workers_set_status_with_client(get_api_client(), &id, &status, reason).await
}

pub async fn workers_set_status_with_client(
    client: &AdminApiClient,
    id: &str,
    status: &str,
    reason: Option<String>,
) -> Result<WorkerResponse, CommandError> {
    validate_worker_id(id)?;
    let status = status.trim().to_uppercase();
    if status != "REVOKED" {
        return Err(validation_error(
            "workers_set_status acepta solo REVOKED (para pausar o reanudar telemetría use workers_set_telemetry_status)",
        ));
    }
    let reason = reason
        .map(|r| r.trim().to_string())
        .filter(|r| !r.is_empty());
    if reason
        .as_ref()
        .is_some_and(|r| r.chars().count() > MAX_REASON_CHARS)
    {
        return Err(validation_error(
            "El motivo admite como máximo 500 caracteres",
        ));
    }
    let body = serde_json::json!({ "status": "REVOKED", "reason": reason });
    let worker: WorkerResponse = client
        .patch_json(&format!("/workers/{id}/status"), &body)
        .await?;
    tracing::info!(worker_id = %id, to = "REVOKED", "Worker revoked");
    Ok(worker)
}

#[tauri::command]
pub async fn workers_set_telemetry_status(
    id: String,
    status: String,
    reason: Option<String>,
) -> Result<WorkerResponse, CommandError> {
    workers_set_telemetry_status_with_client(get_api_client(), &id, &status, reason).await
}

pub async fn workers_set_telemetry_status_with_client(
    client: &AdminApiClient,
    id: &str,
    status: &str,
    reason: Option<String>,
) -> Result<WorkerResponse, CommandError> {
    validate_worker_id(id)?;
    let status = status.trim().to_uppercase();
    if status != "PAUSED" && status != "ACTIVE" {
        return Err(validation_error(format!(
            "telemetry_status must be PAUSED or ACTIVE (got '{}')",
            status
        )));
    }
    let reason = reason
        .map(|r| r.trim().to_string())
        .filter(|r| !r.is_empty());
    if reason
        .as_ref()
        .is_some_and(|r| r.chars().count() > MAX_REASON_CHARS)
    {
        return Err(validation_error(
            "El motivo admite como máximo 500 caracteres",
        ));
    }
    let body = serde_json::json!({ "status": status, "reason": reason });
    let worker: WorkerResponse = client
        .patch_json(&format!("/workers/{id}/telemetry-status"), &body)
        .await?;
    tracing::info!(worker_id = %id, telemetry_status = %status, "Worker telemetry status changed");
    Ok(worker)
}

#[tauri::command]
pub async fn workers_update_consent_config(
    id: String,
    consent_flags: ConsentFlags,
    consent_descriptions: ConsentDescriptions,
) -> Result<ConsentConfigResponse, CommandError> {
    workers_update_consent_config_with_client(
        get_api_client(),
        &id,
        consent_flags,
        consent_descriptions,
    )
    .await
}

/// `PUT /workers/:id/consent-config`. A new version must be re-accepted by the
/// worker before collection resumes (`requires_worker_acceptance`).
pub async fn workers_update_consent_config_with_client(
    client: &AdminApiClient,
    id: &str,
    consent_flags: ConsentFlags,
    consent_descriptions: ConsentDescriptions,
) -> Result<ConsentConfigResponse, CommandError> {
    validate_worker_id(id)?;
    validate_consent_descriptions(&consent_flags, &consent_descriptions)?;
    let mut normalized_desc = consent_descriptions;
    normalized_desc.retain_enabled(&consent_flags);

    let body = serde_json::json!({
        "consent_flags": consent_flags,
        "consent_descriptions": normalized_desc
    });

    let resp: ConsentConfigResponse = client
        .put_json(&format!("/workers/{id}/consent-config"), &body)
        .await?;
    tracing::info!(
        worker_id = %id,
        consent_version = resp.consent_version,
        requires_acceptance = resp.requires_worker_acceptance,
        "Consent configuration updated"
    );
    Ok(resp)
}

pub async fn workers_get_consent_records_with_client(
    client: &AdminApiClient,
    id: &str,
) -> Result<Vec<ConsentRecord>, CommandError> {
    validate_worker_id(id)?;
    let records: CollectionResponse<ConsentRecord> = client
        .get_collection(&format!("/workers/{id}/consent-records?per_page=100"))
        .await?;
    Ok(records.data)
}

#[tauri::command]
pub async fn workers_get_consent_records(id: String) -> Result<Vec<ConsentRecord>, CommandError> {
    workers_get_consent_records_with_client(get_api_client(), &id).await
}

#[tauri::command]
pub async fn workers_update(
    id: String,
    form: UpdateWorkerForm,
) -> Result<WorkerResponse, CommandError> {
    workers_update_with_client(get_api_client(), &id, form).await
}

pub async fn workers_update_with_client(
    client: &AdminApiClient,
    id: &str,
    form: UpdateWorkerForm,
) -> Result<WorkerResponse, CommandError> {
    validate_worker_id(id)?;
    let body = form.to_body()?;
    let worker: WorkerResponse = client.put_json(&format!("/workers/{id}"), &body).await?;
    tracing::info!(worker_id = %id, "Worker profile updated");
    Ok(worker)
}

#[tauri::command]
pub async fn workers_delete(id: String) -> Result<(), CommandError> {
    workers_delete_with_client(get_api_client(), &id).await
}

/// Soft delete (RF-ADMIN-03-4): the server revokes the worker's credentials immediately.
pub async fn workers_delete_with_client(
    client: &AdminApiClient,
    id: &str,
) -> Result<(), CommandError> {
    validate_worker_id(id)?;
    client.delete(&format!("/workers/{id}")).await?;
    tracing::info!(worker_id = %id, "Worker soft-deleted");
    Ok(())
}

#[cfg(test)]
mod tests;
