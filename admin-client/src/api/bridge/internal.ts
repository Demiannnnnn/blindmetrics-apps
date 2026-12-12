// admin-client/src/api/bridge/internal.ts — Internals shared by the bridge modules; not re-exported from tauri-bridge.ts.

import type {
  AdminProfile,
} from '../types';

/** Where the bridge keeps the signed-in admin between calls (shared by the domain modules). */
export const session: { current: AdminProfile | null } = { current: null };

export function requireTauri(command: string): never {
  throw new Error(`${command} IPC unavailable outside Tauri`);
}
