//! Agreed schedule (jornada pactada): validation, disconnection window and the update command (ATT-11).

use super::*;

/// Strict `HH:MM` (00:00–23:59) to minutes since midnight.
pub fn time_to_minutes_str(t: &str) -> Option<u32> {
    let b = t.trim().as_bytes();
    if b.len() != 5 || b[2] != b':' {
        return None;
    }
    let digits = |x: &[u8]| -> Option<u32> {
        x.iter().try_fold(0u32, |acc, c| {
            c.is_ascii_digit().then(|| acc * 10 + u32::from(c - b'0'))
        })
    };
    let h = digits(&b[0..2])?;
    let m = digits(&b[3..5])?;
    (h <= 23 && m <= 59).then_some(h * 60 + m)
}

/// Length of the disconnection window in minutes; a window may cross midnight.
pub fn calculate_disconnection_minutes(start: &str, end: &str) -> Result<u32, CommandError> {
    let s = time_to_minutes_str(start)
        .ok_or_else(|| validation_error("Hora de inicio de desconexión inválida"))?;
    let e = time_to_minutes_str(end)
        .ok_or_else(|| validation_error("Hora de fin de desconexión inválida"))?;
    let mins = if e >= s { e - s } else { 24 * 60 - s + e };
    Ok(mins)
}

/// Schedule rules that do not depend on the work mode. Exceeding the daily/weekly legal
/// maximum is **not** an error here (ATT-11): the server answers with `warnings`.
pub fn validate_schedule_basic(schedule: &ScheduleInput) -> Result<(), CommandError> {
    if schedule.journey_type == JourneyType::Exceptional {
        let res = schedule.exceptional_resolution.as_ref().ok_or_else(|| {
            validation_error("Jornada excepcional requiere número y fecha de resolución de la DT")
        })?;
        if res.number.trim().is_empty() {
            return Err(validation_error(
                "El número de resolución no puede estar vacío",
            ));
        }
        validate_date(&res.date, "La fecha de resolución")?;
    }

    if schedule.days.is_empty() {
        return Err(validation_error(
            "La jornada debe tener al menos un día de trabajo.",
        ));
    }
    let mut seen = std::collections::BTreeSet::new();
    for day in &schedule.days {
        if !(1..=7).contains(&day.weekday) {
            return Err(validation_error(
                "Día de la semana inválido (debe ser 1 a 7)",
            ));
        }
        if !seen.insert(day.weekday) {
            return Err(validation_error(format!(
                "El día {} está repetido en la jornada",
                day.weekday
            )));
        }
        let s = time_to_minutes_str(&day.start).ok_or_else(|| {
            validation_error(format!("Hora de entrada inválida en día {}", day.weekday))
        })?;
        let e = time_to_minutes_str(&day.end).ok_or_else(|| {
            validation_error(format!("Hora de salida inválida en día {}", day.weekday))
        })?;
        if s >= e {
            return Err(validation_error(format!(
                "La hora de entrada debe ser anterior a la hora de salida en día {}",
                day.weekday
            )));
        }
        match (&day.break_start, &day.break_end) {
            (None, None) => {}
            (Some(bs), Some(be)) => {
                let bs_min = time_to_minutes_str(bs)
                    .ok_or_else(|| validation_error("Hora de inicio de colación inválida"))?;
                let be_min = time_to_minutes_str(be)
                    .ok_or_else(|| validation_error("Hora de fin de colación inválida"))?;
                if bs_min < s || be_min > e || bs_min >= be_min {
                    return Err(validation_error(format!(
                        "Franja de colación inválida dentro de la jornada en día {}",
                        day.weekday
                    )));
                }
            }
            _ => {
                return Err(validation_error(format!(
                    "La colación requiere inicio y término en día {}",
                    day.weekday
                )))
            }
        }
    }

    if let Some(disc) = &schedule.disconnection {
        let disc_mins = calculate_disconnection_minutes(&disc.start, &disc.end)?;
        if disc_mins < active_labour_rules().min_disconnection_minutes() {
            return Err(disconnection_too_short_error());
        }
    }

    validate_date(&schedule.effective_from, "La fecha de vigencia")?;
    if schedule
        .note
        .as_deref()
        .is_some_and(|n| n.chars().count() > MAX_REASON_CHARS)
    {
        return Err(validation_error(
            "La nota admite como máximo 500 caracteres",
        ));
    }

    Ok(())
}

/// Minimum continuous disconnection not met (CT art. 152 quáter J, PORT-03).
pub(super) fn disconnection_too_short_error() -> CommandError {
    validation_error(format!(
        "La desconexión debe ser de al menos {} horas continuas.",
        active_labour_rules().min_disconnection_hours
    ))
}

/// Full schedule validation for a worker with the given modality. CT art. 152 quáter J:
/// `REMOTE`/`HYBRID` need a disconnection window of at least 12 continuous hours.
pub fn validate_schedule(
    schedule: &ScheduleInput,
    work_mode: WorkMode,
) -> Result<(), CommandError> {
    validate_schedule_basic(schedule)?;

    if work_mode != WorkMode::OnSite {
        let disc = schedule.disconnection.as_ref().ok_or_else(|| {
            validation_error(format!(
                "Se requiere franja de desconexión (≥ {} h continuas) para teletrabajo o jornada mixta.",
                active_labour_rules().min_disconnection_hours
            ))
        })?;
        let disc_mins = calculate_disconnection_minutes(&disc.start, &disc.end)?;
        if disc_mins < active_labour_rules().min_disconnection_minutes() {
            return Err(disconnection_too_short_error());
        }
    }

    Ok(())
}

pub fn parse_schedule_update_response(
    value: serde_json::Value,
) -> Result<ScheduleUpdateResponse, CommandError> {
    if let Ok(resp) = serde_json::from_value::<ScheduleUpdateResponse>(value.clone()) {
        return Ok(resp);
    }
    if let Ok(schedule) = serde_json::from_value::<ScheduleResponse>(value.clone()) {
        let warnings = schedule.warnings.clone().unwrap_or_default();
        return Ok(ScheduleUpdateResponse { schedule, warnings });
    }
    Err(CommandError::new(
        "DESERIALIZATION_ERROR",
        "Formato de respuesta de actualización de jornada desconocido",
    ))
}

#[tauri::command]
pub async fn workers_update_schedule(
    id: String,
    schedule: ScheduleInput,
) -> Result<ScheduleUpdateResponse, CommandError> {
    workers_update_schedule_with_client(get_api_client(), &id, schedule).await
}

pub async fn workers_update_schedule_with_client(
    client: &AdminApiClient,
    id: &str,
    schedule: ScheduleInput,
) -> Result<ScheduleUpdateResponse, CommandError> {
    validate_worker_id(id)?;
    // The disconnection rule depends on the worker's modality (CT art. 152 quáter J), and an
    // art. 22 exempt worker has no agreed schedule (ATT-12).
    let worker = workers_get_with_client(client, id).await?;
    if worker.art22_exempt {
        return Err(validation_error(
            "El trabajador está excluido de la limitación de jornada (art. 22): no tiene jornada pactada.",
        ));
    }
    validate_schedule(&schedule, worker.work_mode)?;

    let raw: serde_json::Value = client
        .put_json(&format!("/workers/{id}/schedule"), &schedule)
        .await?;
    let resp = parse_schedule_update_response(raw)?;
    tracing::info!(worker_id = %id, "Worker schedule updated");
    Ok(resp)
}
