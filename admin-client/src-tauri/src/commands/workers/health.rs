//! Telemetry health of the workforce: workers without data and recent consent rejections (TASK-ADMIN-25).

use super::*;

/// Consent rejection/withdrawal decision for telemetry health (RF-ADMIN-25-1, API TASK-35).
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ConsentRejectionDecision {
    Rejected,
    Withdrawn,
}

impl ConsentRejectionDecision {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Rejected => "REJECTED",
            Self::Withdrawn => "WITHDRAWN",
        }
    }
}

/// Worker item in the `active_without_data` list (RF-ADMIN-25-1).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ActiveWithoutDataWorker {
    pub id: String,
    pub name: String,
    pub last_telemetry_at: Option<String>,
    pub active_since: String,
}

/// Summary of active workers without recent telemetry (RF-ADMIN-25-1).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ActiveWithoutDataSummary {
    pub total: usize,
    pub workers: Vec<ActiveWithoutDataWorker>,
}

/// Worker item in the `recent_rejections` list (RF-ADMIN-25-1).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct RecentRejectionWorker {
    pub id: String,
    pub name: String,
    pub decision: ConsentRejectionDecision,
    pub decided_at: String,
    pub consent_version: i32,
}

/// Summary of workers who recently rejected or withdrew consent (RF-ADMIN-25-1).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct RecentRejectionsSummary {
    pub total: usize,
    pub workers: Vec<RecentRejectionWorker>,
}

/// Telemetry health overview for the admin dashboard (RF-ADMIN-25-1, API TASK-35).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct TelemetryHealthResponse {
    pub generated_at: String,
    pub stale_hours: u32,
    pub since_days: u32,
    pub active_without_data: ActiveWithoutDataSummary,
    pub recent_rejections: RecentRejectionsSummary,
}

/// Query parameters for `GET /api/v1/workers/telemetry-health` (RF-ADMIN-25-1).
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct TelemetryHealthQuery {
    pub stale_hours: Option<u32>,
    pub since_days: Option<u32>,
    pub limit: Option<usize>,
}

impl TelemetryHealthQuery {
    /// Builds `/workers/telemetry-health?…` with validated parameters.
    pub fn to_endpoint(&self) -> Result<String, CommandError> {
        let mut params = Vec::new();
        if let Some(sh) = self.stale_hours {
            if !(1..=168).contains(&sh) {
                return Err(validation_error("stale_hours debe estar entre 1 y 168"));
            }
            params.push(format!("stale_hours={sh}"));
        }
        if let Some(sd) = self.since_days {
            if !(1..=90).contains(&sd) {
                return Err(validation_error("since_days debe estar entre 1 y 90"));
            }
            params.push(format!("since_days={sd}"));
        }
        if let Some(lim) = self.limit {
            if !(1..=200).contains(&lim) {
                return Err(validation_error("limit debe estar entre 1 y 200"));
            }
            params.push(format!("limit={lim}"));
        }
        if params.is_empty() {
            Ok("/workers/telemetry-health".to_string())
        } else {
            Ok(format!("/workers/telemetry-health?{}", params.join("&")))
        }
    }
}

/// Queries telemetry health for active workers without recent telemetry and recent rejections
/// (RF-ADMIN-25-1, API TASK-35).
pub async fn workers_telemetry_health_with_client(
    client: &AdminApiClient,
    query: Option<TelemetryHealthQuery>,
) -> Result<TelemetryHealthResponse, CommandError> {
    let endpoint = query.unwrap_or_default().to_endpoint()?;
    Ok(client.get_json(&endpoint).await?)
}

#[tauri::command]
pub async fn workers_telemetry_health(
    query: Option<TelemetryHealthQuery>,
) -> Result<TelemetryHealthResponse, CommandError> {
    workers_telemetry_health_with_client(get_api_client(), query).await
}
