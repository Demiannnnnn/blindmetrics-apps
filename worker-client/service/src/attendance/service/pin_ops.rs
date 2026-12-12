//! PIN of the attendance service: set, change, check, reset by email code and PIN events (AGENT-12).

use super::*;

impl AttendanceService {
    pub(super) fn reset_window_active(&self) -> bool {
        lock(&self.reset_window_until).is_some_and(|until| self.clock.now() < until)
    }

    /// Checks a PIN with the growing delay of RF-AGENT-12-6 (never a permanent lock).
    pub(super) async fn check_pin(&self, pin: &SecretPin) -> Result<(), OpError> {
        let Some(verifier) = self.creds.get_pin_verifier() else {
            return Err(OpError::new(
                "PIN_NOT_SET",
                "Crea tu PIN de asistencia antes de continuar.",
            ));
        };
        if let Err(wait) = lock(&self.pin_attempts).check(self.clock.now()) {
            return Err(OpError::new(
                "PIN_RETRY_LATER",
                format!("Espera {wait} s para reintentar."),
            )
            .with_retry(Some(wait)));
        }
        let candidate = pin.expose().clone();
        let ok = tokio::task::spawn_blocking(move || verifier.verify(&candidate))
            .await
            .unwrap_or(false);
        let mut attempts = lock(&self.pin_attempts);
        if ok {
            attempts.record_success();
            return Ok(());
        }
        let delay = attempts.record_failure(self.clock.now());
        tracing::info!(failures = attempts.failures(), "wrong attendance PIN");
        let message = if delay > 0 {
            format!("PIN incorrecto. Espera {delay} s para reintentar.")
        } else {
            "PIN incorrecto.".to_string()
        };
        Err(OpError::new("PIN_INCORRECT", message).with_retry(Some(delay)))
    }

    pub(super) async fn store_new_pin(&self, pin: &SecretPin) -> Result<(), OpError> {
        let run = self.worker_self().and_then(|m| m.run);
        validate_pin(pin.expose(), run.as_deref()).map_err(policy_error)?;
        let candidate = pin.expose().clone();
        let verifier = tokio::task::spawn_blocking(move || PinVerifier::create(&candidate))
            .await
            .map_err(store_error)?
            .map_err(store_error)?;
        self.creds
            .set_pin_verifier(&verifier)
            .map_err(store_error)?;
        lock(&self.pin_attempts).record_success();
        Ok(())
    }

    /// Reports a PIN event; on failure it is kept and retried later (never blocks, RF-AGENT-12-5).
    pub(super) async fn report_pin_event(&self, event: CredentialEvent) {
        let mut queue: Vec<CredentialEvent> = self
            .creds
            .get_pending_pin_event()
            .map(|raw| raw.split(',').filter_map(CredentialEvent::parse).collect())
            .unwrap_or_default();
        queue.push(event);
        self.deliver_pin_events(queue).await;
    }

    pub(super) async fn deliver_pin_events(&self, mut queue: Vec<CredentialEvent>) {
        while let Some(event) = queue.first().copied() {
            let api = self.api.clone();
            let res = with_access_token(&api, self.creds.as_ref(), |token| {
                let api = api.clone();
                async move { api.post_credential_event(&token, event).await }
            })
            .await;
            match res {
                Ok(()) => {
                    queue.remove(0);
                }
                Err(e) => {
                    tracing::info!("PIN event not delivered yet, will retry: {e}");
                    break;
                }
            }
        }
        let pending = queue
            .iter()
            .map(|e| e.as_str())
            .collect::<Vec<_>>()
            .join(",");
        let _ = self
            .creds
            .set_pending_pin_event((!pending.is_empty()).then_some(pending.as_str()));
    }

    /// Retries PIN events that could not be delivered (background loop).
    pub async fn retry_pin_events(&self) {
        let Some(raw) = self.creds.get_pending_pin_event() else {
            return;
        };
        if !self.linked() {
            return;
        }
        let queue = raw.split(',').filter_map(CredentialEvent::parse).collect();
        self.deliver_pin_events(queue).await;
    }

    /// `SET_PIN`: first PIN, or a new one right after a verified reset code.
    pub async fn set_pin(&self, pin: &SecretPin) -> Result<(), OpError> {
        if !self.linked() {
            return Err(OpError::new(
                "NOT_ENROLLED",
                "Este equipo no está vinculado.",
            ));
        }
        let existed = self.creds.get_pin_verifier().is_some();
        if existed && !self.reset_window_active() {
            return Err(OpError::new(
                "PIN_ALREADY_SET",
                "Ya tienes un PIN. Usa Cambiar PIN o Olvidé mi PIN.",
            ));
        }
        self.store_new_pin(pin).await?;
        *lock(&self.reset_window_until) = None;
        tracing::info!("attendance PIN set");
        self.changed();
        let event = if existed {
            CredentialEvent::PinChanged
        } else {
            CredentialEvent::PinSet
        };
        self.report_pin_event(event).await;
        Ok(())
    }

    /// `CHANGE_PIN { current, new }`.
    pub async fn change_pin(&self, current: &SecretPin, new: &SecretPin) -> Result<(), OpError> {
        if !self.linked() {
            return Err(OpError::new(
                "NOT_ENROLLED",
                "Este equipo no está vinculado.",
            ));
        }
        self.check_pin(current).await?;
        self.store_new_pin(new).await?;
        tracing::info!("attendance PIN changed");
        self.changed();
        self.report_pin_event(CredentialEvent::PinChanged).await;
        Ok(())
    }

    /// `REQUEST_PIN_RESET`: the server emails a code to the worker's personal email.
    pub async fn request_pin_reset(&self) -> Result<(), OpError> {
        let api = self.api.clone();
        with_access_token(&api, self.creds.as_ref(), |token| {
            let api = api.clone();
            async move { api.request_pin_reset(&token).await }
        })
        .await
        .map_err(|e| self.reset_error(e))
    }

    /// `VERIFY_PIN_RESET { code }` → opens the 10-minute `SET_PIN` window.
    pub async fn verify_pin_reset(&self, code: &str) -> Result<u64, OpError> {
        let code = code.trim();
        if code.is_empty() || code.len() > 32 || !code.chars().all(|c| c.is_ascii_alphanumeric()) {
            return Err(OpError::new(
                "INVALID_RESET_CODE",
                "El código no es válido o ya venció.",
            ));
        }
        let api = self.api.clone();
        let owned = code.to_string();
        with_access_token(&api, self.creds.as_ref(), |token| {
            let api = api.clone();
            let code = owned.clone();
            async move { api.verify_pin_reset(&token, &code).await }
        })
        .await
        .map_err(|e| self.reset_error(e))?;
        *lock(&self.reset_window_until) =
            Some(self.clock.now() + Duration::seconds(PIN_RESET_WINDOW_SECS as i64));
        lock(&self.pin_attempts).record_success();
        tracing::info!("PIN reset code verified");
        Ok(PIN_RESET_WINDOW_SECS)
    }

    pub(super) fn reset_error(&self, err: SessionError) -> OpError {
        match &err {
            SessionError::Api(AgentError::Api {
                status: 429,
                retry_after_seconds,
                ..
            }) => {
                return OpError::new(
                    "RATE_LIMITED",
                    "Hiciste demasiados intentos. Espera un momento.",
                )
                .with_retry(*retry_after_seconds)
            }
            SessionError::Api(e) if e.reason() == Some("INVALID_RESET_CODE") => {
                return OpError::new("INVALID_RESET_CODE", "El código no es válido o ya venció.")
            }
            _ => {}
        }
        self.session_error(err)
    }

    // ---- marks (ATT-01..04, ATT-08, ATT-10) -------------------------------------------------
}
