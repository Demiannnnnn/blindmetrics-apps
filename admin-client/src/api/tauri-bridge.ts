// admin-client/src/api/tauri-bridge.ts — single entry point of the admin bridge (conventions.md).
// The code lives in ./bridge/ by domain (PORT-06); everything is re-exported here so imports stay unchanged.

export * from './types';
export * from './bridge/common';
export * from './bridge/auth';
export * from './bridge/telemetry';
export * from './bridge/workers';
export * from './bridge/vault';
export * from './bridge/legal';
export * from './bridge/employer';
export * from './bridge/attendance';
export * from './bridge/reports';
