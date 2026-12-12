// admin-client/src/api/bridge/auth.ts — Admin session: login, Google sign-in, lock/unlock, events, subscription and devices.

import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type {
  AdminDevice,
  AdminProfile,
  SubscriptionBlock,
  SubscriptionStatus,
} from '../types';
import { isDemoMode } from './common';
import { requireTauri, session } from './internal';

// The server URL is compiled into the Rust side (TELEMETRY_API_URL, src-tauri/build.rs): the
// WebView never chooses or stores which server the app talks to.
export async function adminLogin(email: string, pass: string): Promise<AdminProfile> {
  if (isTauri()) {
    try {
      const profile = await invoke<AdminProfile>('admin_login', {
        email,
        password: pass,
      });
      session.current = profile;
      return profile;
    } catch (err) {
      if (isDemoMode) {
        console.warn("Tauri admin_login API call returned error, demo fallback enabled:", err);
        const localProfile: AdminProfile = {
          id: "admin-local-demo",
          email,
          name: email.split('@')[0],
          organization: "Acme SpA (Demo)",
        };
        session.current = localProfile;
        return localProfile;
      }
      throw err;
    }
  }

  // Web Browser mode: only permitted when explicitly running in demo mode
  if (isDemoMode) {
    const profile: AdminProfile = {
      id: "admin-offline-demo",
      email,
      name: email.split('@')[0],
      organization: "Acme SpA (Demo)",
    };
    session.current = profile;
    return profile;
  }

  throw new Error("Direct API calls from browser/web are prohibited (SEC-06). Please launch the Tauri desktop client.");
}

export async function adminRegister(
  name: string,
  email: string,
  pass: string,
  organization: string,
): Promise<AdminProfile> {

  if (isTauri()) {
    try {
      const profile = await invoke<AdminProfile>('admin_register', {
        name,
        email,
        password: pass,
        organization,
      });
      session.current = profile;
      return profile;
    } catch (err) {
      if (isDemoMode) {
        console.warn("Tauri admin_register API error, demo fallback enabled:", err);
        const profile: AdminProfile = {
          id: `admin-demo-${Date.now()}`,
          name,
          email,
          organization,
        };
        session.current = profile;
        return profile;
      }
      throw err;
    }
  }

  if (isDemoMode) {
    const profile: AdminProfile = {
      id: `admin-demo-${Date.now()}`,
      name,
      email,
      organization,
    };
    session.current = profile;
    return profile;
  }

  throw new Error("Direct API calls from browser/web are prohibited (SEC-06). Please launch the Tauri desktop client.");
}

export async function adminLogout(): Promise<void> {
  session.current = null;
  if (isTauri()) {
    try {
      await invoke('admin_logout');
    } catch (err) {
      console.warn("Logout error:", err);
    }
  }
}

export async function getAdminSession(): Promise<AdminProfile | null> {
  if (session.current) return session.current;
  if (isTauri()) {
    try {
      const sess = await invoke<AdminProfile | null>('admin_get_session');
      if (sess) {
        session.current = sess;
        return sess;
      }
    } catch (err) {
      console.warn("getAdminSession error:", err);
    }
  }
  return null;
}

/**
 * Public key derived from the private key in the OS keystore. Never generates a key:
 * keys are created only through the vault flows (ADMIN-11, SEC-13).
 */
export async function getAdminPublicKey(): Promise<string> {
  if (isTauri()) {
    return await invoke<string>('admin_get_public_key');
  }
  if (isDemoMode) {
    return 'v3bQ4f8r9s2w8e4y1u7i5o0p3a6s9d2f5g8h1j4k7l0=';
  }
  throw new Error('Admin public key unavailable outside Tauri native keystore.');
}

export async function lockAndFlushMemory(): Promise<void> {
  if (isTauri()) {
    try {
      await invoke('admin_lock_and_flush_memory');
    } catch (err) {
      console.warn("Tauri admin_lock_and_flush_memory error:", err);
    }
  }
  session.current = null;
  console.info("Security Auto-lock: Session memory and decrypted records purged.");
}

export async function adminUnlock(password: string): Promise<AdminProfile> {
  if (isTauri()) {
    const profile = await invoke<AdminProfile>('admin_unlock', { password });
    session.current = profile;
    return profile;
  }
  if (isDemoMode) {
    if (password === 'admin123' || password.length >= 6) {
      const profile: AdminProfile = {
        id: 'admin-demo-1',
        name: 'Administrador Demo',
        email: 'admin@telemetry.cl',
        organization: 'Organización Demo',
      };
      session.current = profile;
      return profile;
    }
    throw new Error("Contraseña incorrecta en modo demostración (Use 'admin123').");
  }
  throw new Error("admin_unlock IPC unavailable outside Tauri");
}

export async function adminIsLocked(): Promise<boolean> {
  if (isTauri()) {
    return await invoke<boolean>('admin_is_locked');
  }
  return false;
}

// ---------------------------------------------------------------- session (INT-02, ADMIN-10)

export async function googleSignInAvailable(): Promise<boolean> {
  if (isTauri()) {
    try {
      return await invoke<boolean>('google_sign_in_available');
    } catch {
      return false;
    }
  }
  return false;
}

export async function adminLoginGoogle(): Promise<AdminProfile> {
  if (isTauri()) {
    const profile = await invoke<AdminProfile>('admin_login_google');
    session.current = profile;
    return profile;
  }
  return requireTauri('admin_login_google');
}

export async function adminCancelGoogleLogin(): Promise<void> {
  if (isTauri()) {
    await invoke('admin_cancel_google_login');
    return;
  }
  if (isDemoMode) {
    return;
  }
  return requireTauri('admin_cancel_google_login');
}

export async function adminUpdateProfile(update: { name?: string; organization?: string }): Promise<AdminProfile> {
  if (isTauri()) {
    const profile = await invoke<AdminProfile>('admin_update_profile', { update });
    session.current = profile;
    return profile;
  }
  if (isDemoMode && session.current) {
    session.current = { ...session.current, ...update };
    return session.current;
  }
  return requireTauri('admin_update_profile');
}

/** Forgets the cached profile so the next getAdminSession() reads it from Rust. */
export function clearCachedSession(): void {
  session.current = null;
}

type Unlisten = () => void;

/** `session-expired` from Rust (DEVICE_REVOKED, TOKEN_REUSE_DETECTED, SESSION_EXPIRED). */
export async function onSessionExpired(handler: (reason: string) => void): Promise<Unlisten> {
  if (!isTauri()) return () => undefined;
  return listen<{ reason: string }>('session-expired', event => {
    session.current = null;
    handler(event.payload?.reason || 'SESSION_EXPIRED');
  });
}

/** `subscription-blocked` from Rust (402/403 SUBSCRIPTION_* on any call, ADMIN-12). */
export async function onSubscriptionBlocked(handler: (block: SubscriptionBlock) => void): Promise<Unlisten> {
  if (!isTauri()) return () => undefined;
  return listen<SubscriptionBlock>('subscription-blocked', event => handler(event.payload));
}

// ---------------------------------------------------------------- subscription (ADMIN-12)

export async function subscriptionStatus(): Promise<SubscriptionStatus> {
  if (isTauri()) return await invoke<SubscriptionStatus>('subscription_status');
  if (isDemoMode) {
    return {
      status: 'TRIAL',
      effective_status: 'TRIAL',
      reason: null,
      expires_at: null,
      grace_period_ends_at: null,
      trial_days_left: 14,
      status_changed_at: null,
      portal_url: null,
      support_email: null,
      billing_configured: false,
    };
  }
  return requireTauri('subscription_status');
}

export async function openBillingPortal(): Promise<void> {
  if (isTauri()) return await invoke<void>('open_billing_portal');
  return requireTauri('open_billing_portal');
}

// ---------------------------------------------------------------- devices (ADMIN-10)

export async function devicesList(): Promise<AdminDevice[]> {
  if (isTauri()) return await invoke<AdminDevice[]>('devices_list');
  if (isDemoMode) return [];
  return requireTauri('devices_list');
}

export async function devicesRename(id: string, name: string): Promise<AdminDevice> {
  if (isTauri()) return await invoke<AdminDevice>('devices_rename', { id, name });
  return requireTauri('devices_rename');
}

/** Returns true when the revoked device was this one (the session ends). */
export async function devicesRevoke(id: string): Promise<boolean> {
  if (isTauri()) {
    const wasCurrent = await invoke<boolean>('devices_revoke', { id });
    if (wasCurrent) session.current = null;
    return wasCurrent;
  }
  return requireTauri('devices_revoke');
}
