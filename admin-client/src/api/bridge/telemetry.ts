// admin-client/src/api/bridge/telemetry.ts — Telemetry decryption (zero-knowledge: plaintext only in this process).

import { invoke, isTauri } from '@tauri-apps/api/core';
import { DecryptedTelemetryRecord, isDemoMode } from './common';

export async function simulateAndDecrypt(): Promise<DecryptedTelemetryRecord> {
  if (isTauri()) {
    try {
      return await invoke<DecryptedTelemetryRecord>('admin_simulate_and_decrypt');
    } catch (err) {
      console.error("admin_simulate_and_decrypt IPC error:", err);
      throw err;
    }
  }

  if (isDemoMode) {
    return {
      id: `sim-${Date.now().toString().slice(-6)}`,
      client_timestamp: new Date().toISOString(),
      payload: {
        self_test: true,
        description: 'Autoprueba local de cifrado y descifrado (modo demo)',
        encrypted_at: new Date().toISOString(),
      },
    };
  }

  throw new Error("Telemetry decryption pipeline unavailable outside Tauri desktop client.");
}

export async function decryptRecords(records: any[]): Promise<DecryptedTelemetryRecord[]> {
  if (isTauri()) {
    try {
      return await invoke<DecryptedTelemetryRecord[]>('admin_decrypt_records', { records });
    } catch (err) {
      console.error("Parallel decryption IPC failure:", err);
      throw err;
    }
  }

  if (isDemoMode) {
    return records.map(r => ({
      id: r.id,
      client_timestamp: r.client_timestamp,
      payload: r.payload || {},
    }));
  }

  throw new Error("Telemetry decryption pipeline unavailable outside Tauri desktop client.");
}

export async function fetchAndDecryptTelemetry(
  workerId: string,
  category: string,
  from?: string,
  to?: string,
  subcategory?: string,
  page?: number,
  perPage?: number,
): Promise<DecryptedTelemetryRecord[]> {
  if (isTauri()) {
    try {
      return await invoke<DecryptedTelemetryRecord[]>('fetch_and_decrypt_telemetry', {
        workerId,
        category,
        from,
        to,
        subcategory,
        page,
        perPage,
      });
    } catch (err) {
      console.error("fetch_and_decrypt_telemetry IPC failure:", err);
      throw err;
    }
  }

  if (isDemoMode) {
    return [];
  }

  throw new Error("Telemetry decryption pipeline unavailable outside Tauri desktop client.");
}
