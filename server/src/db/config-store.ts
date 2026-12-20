import type { DatabaseSync } from 'node:sqlite';
import { parseAppConfig, type AppConfig } from '../config/config.js';
import { str } from './database.js';

/** Validates raw config and stores one row per top-level section. */
export function writeConfig(db: DatabaseSync, raw: unknown): void {
  const config = parseAppConfig(raw);
  const insert = db.prepare('INSERT INTO config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  for (const [key, value] of Object.entries(config)) insert.run(key, JSON.stringify(value));
}

export function loadConfig(db: DatabaseSync): AppConfig {
  const raw: Record<string, unknown> = {};
  for (const row of db.prepare('SELECT key, value FROM config').all()) raw[str(row, 'key')] = JSON.parse(str(row, 'value'));
  return parseAppConfig(raw);
}
