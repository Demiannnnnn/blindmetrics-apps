//! Worker DTOs and enums: work mode, journey, statuses, schedule, enrollment and consent (TASK-ADMIN-03/08/09).

use super::*;

/// Work modality (`api-contract.md` §11). Closed set: unknown values fail to deserialize.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum WorkMode {
    OnSite,
    Remote,
    Hybrid,
}

impl WorkMode {
    /// Case-insensitive parse used by list filters and update forms.
    pub fn parse(raw: &str) -> Result<Self, CommandError> {
        match raw.trim().to_uppercase().as_str() {
            "ON_SITE" => Ok(Self::OnSite),
            "REMOTE" => Ok(Self::Remote),
            "HYBRID" => Ok(Self::Hybrid),
            _ => Err(validation_error(
                "Modalidad debe ser ON_SITE, REMOTE o HYBRID",
            )),
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::OnSite => "ON_SITE",
            Self::Remote => "REMOTE",
            Self::Hybrid => "HYBRID",
        }
    }
}

/// Journey type of an agreed schedule (R38 art. 25.1 e).
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum JourneyType {
    Fixed,
    Shifts,
    Cycles,
    Biweekly,
    Exceptional,
    PartTime,
}

/// Who asked for a schedule version.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum RequestedBy {
    Employer,
    Worker,
}

/// Telemetry state of a worker, independent from `status` (`domain.md` §5).
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum TelemetryStatus {
    NotRequested,
    PendingDecision,
    Accepted,
    Declined,
    Paused,
}

/// Link/terms lifecycle of a worker (contract v3 §12).
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum WorkerStatus {
    PendingEnrollment,
    PendingTerms,
    Active,
    Revoked,
}

impl WorkerStatus {
    pub fn parse(raw: &str) -> Result<Self, CommandError> {
        match raw.trim().to_uppercase().as_str() {
            "PENDING_ENROLLMENT" => Ok(Self::PendingEnrollment),
            "PENDING_TERMS" => Ok(Self::PendingTerms),
            "ACTIVE" => Ok(Self::Active),
            "REVOKED" => Ok(Self::Revoked),
            _ => Err(validation_error(format!("Unknown worker status '{raw}'"))),
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::PendingEnrollment => "PENDING_ENROLLMENT",
            Self::PendingTerms => "PENDING_TERMS",
            Self::Active => "ACTIVE",
            Self::Revoked => "REVOKED",
        }
    }
}

pub(super) fn default_work_mode() -> WorkMode {
    WorkMode::OnSite
}

pub(super) fn default_telemetry_status() -> TelemetryStatus {
    TelemetryStatus::NotRequested
}

pub(super) fn default_role_type() -> String {
    "OFFICE".to_string()
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ExceptionalResolution {
    pub number: String,
    pub date: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ScheduleDay {
    pub weekday: u8,
    pub start: String,
    pub end: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub break_start: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub break_end: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct DisconnectionWindow {
    pub start: String,
    pub end: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ScheduleInput {
    pub journey_type: JourneyType,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub exceptional_resolution: Option<ExceptionalResolution>,
    #[serde(default)]
    pub days: Vec<ScheduleDay>,
    #[serde(default)]
    pub break_counts_as_work: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub disconnection: Option<DisconnectionWindow>,
    #[serde(default)]
    pub location_at_mark: bool,
    pub effective_from: String,
    pub requested_by: RequestedBy,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ScheduleResponse {
    #[serde(default)]
    pub id: Option<String>,
    #[serde(default)]
    pub version: Option<i32>,
    pub journey_type: JourneyType,
    #[serde(default)]
    pub exceptional_resolution: Option<ExceptionalResolution>,
    #[serde(default)]
    pub days: Vec<ScheduleDay>,
    #[serde(default)]
    pub break_counts_as_work: bool,
    #[serde(default)]
    pub disconnection: Option<DisconnectionWindow>,
    #[serde(default)]
    pub location_at_mark: bool,
    pub effective_from: String,
    #[serde(default)]
    pub requested_by: Option<RequestedBy>,
    #[serde(default)]
    pub note: Option<String>,
    #[serde(default)]
    pub created_at: Option<String>,
    #[serde(default)]
    pub warnings: Option<Vec<String>>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ScheduleUpdateResponse {
    pub schedule: ScheduleResponse,
    #[serde(default)]
    pub warnings: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct WorkerWorkplace {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub address: Option<serde_json::Value>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct WorkerDeviceInfo {
    pub hostname: String,
    pub os: String,
    pub app_version: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct WorkerResponse {
    pub id: String,
    pub admin_id: String,
    #[serde(default)]
    pub email: String,
    pub name: String,
    pub device_identifier: Option<String>,
    pub device_info: Option<WorkerDeviceInfo>,
    pub role_type: String, // "OFFICE" | "FIELD"
    pub is_active: bool,
    pub status: WorkerStatus,
    #[serde(default)]
    pub status_changed_at: Option<String>,
    /// Effective flags: the subset the worker accepted.
    pub consent_flags: ConsentFlags,
    pub requested_consent_flags: ConsentFlags,
    pub consent_descriptions: ConsentDescriptions,
    pub consent_version: i32,
    pub accepted_consent_version: Option<i32>,
    pub consent_accepted_at: Option<String>,
    pub enrollment_completed_at: Option<String>,
    #[serde(default)]
    pub enrollment_redeemed_at: Option<String>,
    pub enrollment_expires_at: Option<String>,
    #[serde(default)]
    pub enrollment_expired: bool,
    #[serde(default)]
    pub work_hours_start: Option<String>,
    #[serde(default)]
    pub work_hours_end: Option<String>,
    #[serde(default)]
    pub timezone: Option<String>,
    pub created_at: String,
    pub updated_at: String,

    // v3 fields (RF-ADMIN-14-1)
    #[serde(default)]
    pub run: String,
    #[serde(default)]
    pub personal_email: String,
    #[serde(default)]
    pub job_title: String,
    #[serde(default)]
    pub workplace: Option<WorkerWorkplace>,
    #[serde(default = "default_work_mode")]
    pub work_mode: WorkMode,
    #[serde(default)]
    pub art22_exempt: bool,
    #[serde(default)]
    pub schedule: Option<ScheduleResponse>,
    #[serde(default = "default_telemetry_status")]
    pub telemetry_status: TelemetryStatus,
    #[serde(default)]
    pub terms_accepted_version: Option<String>,
    #[serde(default)]
    pub warnings: Option<Vec<String>>,
    /// Ex-worker portal access deadline (RFC 3339), only for `REVOKED` workers (API TASK-27).
    #[serde(default)]
    pub portal_access_until: Option<String>,
}

/// Enrollment package issued by the API (api-contract §5).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct EnrollmentPackage {
    pub code: String,
    pub expires_at: String,
    pub commitment: String,
    pub safety_code: String,
    pub qr_payload: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct CreateWorkerApiResponse {
    pub worker: WorkerResponse,
    pub enrollment: EnrollmentPackage,
    #[serde(default)]
    pub warnings: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct RegenerateTokenResponse {
    pub enrollment: EnrollmentPackage,
}

/// What the enrollment modal (W3) renders, after local verification (RF-ADMIN-09-2).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct EnrollmentView {
    /// The verified canonical `qr_payload` (base64 of the QR JSON).
    pub qr_payload: String,
    pub code: String,
    pub safety_code: String,
    pub commitment: String,
    pub expires_at: String,
    /// Server the agent will contact (shown to the admin).
    pub api_url: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct CreatedWorker {
    pub worker: WorkerResponse,
    pub enrollment: EnrollmentView,
    #[serde(default)]
    pub warnings: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ConsentConfigResponse {
    pub consent_version: i32,
    pub requires_worker_acceptance: bool,
    pub worker: WorkerResponse,
}

/// Consent evidence row (api-contract §5, granular consent).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ConsentRecord {
    pub id: String,
    pub worker_id: String,
    #[serde(default)]
    pub admin_id: Option<String>,
    pub consent_version: i32,
    /// `ACCEPTED` | `REJECTED` | `WITHDRAWN` | `NARROWED`.
    pub decision: String,
    #[serde(default)]
    pub consent_flags: Option<ConsentFlags>,
    /// Chosen subset; `null` in rows written before granular consent (= all requested).
    #[serde(default)]
    pub accepted_consent_flags: Option<ConsentFlags>,
    #[serde(default)]
    pub consent_descriptions: Option<ConsentDescriptions>,
    #[serde(default)]
    pub manifest_hash: Option<String>,
    pub ip_address: Option<String>,
    pub user_agent: Option<String>,
    #[serde(default)]
    pub app_version: Option<String>,
    pub created_at: String,
}

/// Create-worker form (W2, contract v3 §11). Validation here is authoritative; the React
/// form mirrors it for live messages (RF-ADMIN-14-2).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct CreateWorkerForm {
    pub name: String,
    #[serde(default)]
    pub run: String,
    #[serde(default)]
    pub personal_email: String,
    #[serde(default)]
    pub job_title: String,
    #[serde(default)]
    pub workplace_id: String,
    #[serde(default = "default_work_mode")]
    pub work_mode: WorkMode,
    #[serde(default)]
    pub art22_exempt: bool,
    #[serde(default)]
    pub schedule: Option<ScheduleInput>,
    #[serde(default = "default_role_type")]
    pub role_type: String, // "OFFICE" | "FIELD"
    #[serde(default)]
    pub consent_flags: ConsentFlags,
    #[serde(default)]
    pub consent_descriptions: ConsentDescriptions,
    #[serde(default)]
    pub location_cause: Option<String>,
    #[serde(default)]
    pub timezone: Option<String>,
    #[serde(default)]
    pub enrollment_ttl_hours: Option<u32>,
}

/// Editable worker fields (`PUT /workers/:id`). Consent is edited separately via
/// `workers_update_consent_config`; status via `workers_set_status`.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct UpdateWorkerForm {
    pub name: Option<String>,
    pub run: Option<String>,
    pub personal_email: Option<String>,
    pub role_type: Option<String>,
    pub job_title: Option<String>,
    pub workplace_id: Option<String>,
    pub work_mode: Option<WorkMode>,
    pub art22_exempt: Option<bool>,
    pub location_cause: Option<String>,
    pub timezone: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct WorkerListQuery {
    pub page: Option<usize>,
    pub per_page: Option<usize>,
    pub search: Option<String>,
    pub role_type: Option<String>,
    pub status: Option<String>,
    pub is_active: Option<bool>,
    pub workplace_id: Option<String>,
    pub work_mode: Option<String>,
}
