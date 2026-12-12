//! Portal access for former workers (grant and revoke).

use super::*;

#[tauri::command]
pub async fn workers_grant_portal_access(
    id: String,
    email: String,
) -> Result<WorkerResponse, CommandError> {
    workers_grant_portal_access_with_client(get_api_client(), &id, &email).await
}

/// Enables portal access for an ex-worker (R38 art. 22.1, API TASK-27): read-only, 90 days.
/// The API only accepts `REVOKED` workers (`400 VALIDATION_ERROR` otherwise) and answers `409`
/// when another worker of this admin already uses the email.
pub async fn workers_grant_portal_access_with_client(
    client: &AdminApiClient,
    id: &str,
    email: &str,
) -> Result<WorkerResponse, CommandError> {
    validate_worker_id(id)?;
    let email = email.trim().to_lowercase();
    validate_personal_email(&email)
        .map_err(|_| validation_error("Ingresa un correo válido para el acceso al portal."))?;
    let body = serde_json::json!({ "email": email });
    let worker: WorkerResponse = client
        .post_json(&format!("/workers/{id}/portal-access"), &body)
        .await?;
    // The email itself is never logged.
    tracing::info!(worker_id = %id, until = ?worker.portal_access_until, "Ex-worker portal access granted");
    Ok(worker)
}

#[tauri::command]
pub async fn workers_revoke_portal_access(id: String) -> Result<(), CommandError> {
    workers_revoke_portal_access_with_client(get_api_client(), &id).await
}

/// Removes an ex-worker's portal access before it expires (API TASK-27, `204`).
pub async fn workers_revoke_portal_access_with_client(
    client: &AdminApiClient,
    id: &str,
) -> Result<(), CommandError> {
    validate_worker_id(id)?;
    client
        .delete(&format!("/workers/{id}/portal-access"))
        .await?;
    tracing::info!(worker_id = %id, "Ex-worker portal access removed");
    Ok(())
}
