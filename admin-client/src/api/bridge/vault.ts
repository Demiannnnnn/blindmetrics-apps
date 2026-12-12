// admin-client/src/api/bridge/vault.ts — Admin key: status, server registration and the key vault (ADMIN-11).

import { invoke, isTauri } from '@tauri-apps/api/core';
import type {
  ExportedBackup,
  KeyInstalled,
  KeyStatus,
  ServerBackupConfigured,
  VaultStatus,
} from '../types';
import { isDemoMode } from './common';
import { requireTauri, session } from './internal';

export async function keysStatus(): Promise<KeyStatus> {
  if (isTauri()) {
    return await invoke<KeyStatus>('keys_status');
  }
  if (isDemoMode) {
    return {
      has_local_key: true,
      local_public_key: "demo_pubkey_b64",
      local_fingerprint: "demo_fp_hex",
      server_fingerprint: "demo_fp_hex",
      is_registered_on_server: true,
      matches_server: true,
    };
  }
  throw new Error("keys_status IPC unavailable outside Tauri");
}

export async function keysRegisterOnServer(): Promise<string> {
  if (isTauri()) {
    return await invoke<string>('keys_register_on_server');
  }
  throw new Error("keys_register_on_server IPC unavailable outside Tauri");
}

// ---------------------------------------------------------------- key vault (ADMIN-11)

export async function vaultStatus(): Promise<VaultStatus> {
  if (isTauri()) return await invoke<VaultStatus>('vault_status');
  if (isDemoMode) {
    return {
      key_state: 'OK',
      has_local_key: true,
      local_fingerprint: 'demo'.padEnd(64, '0'),
      registered_fingerprint: 'demo'.padEnd(64, '0'),
      server_backup: { key_backup_enabled: false, public_key_fingerprint: null, updated_at: null, matches_registered_key: false },
      organization: session.current?.organization ?? 'Organización Demo',
    };
  }
  return requireTauri('vault_status');
}

export async function vaultCreateInitialKey(): Promise<KeyInstalled> {
  if (isTauri()) return await invoke<KeyInstalled>('vault_create_initial_key');
  return requireTauri('vault_create_initial_key');
}

export async function vaultExportTkb(masterPassword: string, confirmPassword?: string): Promise<ExportedBackup> {
  if (isTauri()) return await invoke<ExportedBackup>('vault_export_tkb', { masterPassword, confirmPassword });
  return requireTauri('vault_export_tkb');
}

export async function vaultSetupServerBackup(masterPassword: string, confirmPassword: string): Promise<ServerBackupConfigured> {
  if (isTauri()) return await invoke<ServerBackupConfigured>('vault_setup_server_backup', { masterPassword, confirmPassword });
  return requireTauri('vault_setup_server_backup');
}

export async function vaultDeleteServerBackup(): Promise<void> {
  if (isTauri()) return await invoke<void>('vault_delete_server_backup');
  return requireTauri('vault_delete_server_backup');
}

export async function vaultImportBackup(file: Uint8Array, masterPassword: string, replaceLocal: boolean): Promise<KeyInstalled> {
  if (isTauri()) {
    return await invoke<KeyInstalled>('vault_import_backup', {
      fileBytes: Array.from(file),
      masterPassword,
      replaceLocal,
    });
  }
  return requireTauri('vault_import_backup');
}

export async function vaultRecoverFromServer(masterPassword: string, replaceLocal: boolean): Promise<KeyInstalled> {
  if (isTauri()) return await invoke<KeyInstalled>('vault_recover_from_server', { masterPassword, replaceLocal });
  return requireTauri('vault_recover_from_server');
}

export async function vaultGenerateNewKey(acknowledgeDataLoss: boolean, confirmationPhrase: string): Promise<KeyInstalled> {
  if (isTauri()) {
    return await invoke<KeyInstalled>('vault_generate_new_key', { acknowledgeDataLoss, confirmationPhrase });
  }
  return requireTauri('vault_generate_new_key');
}
