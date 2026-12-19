import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const machine = { ...process.env }; // what was set before .env
let inFile = new Set();
// CMO_ENV points at another .env, as the tests do so they never read the real one.
const envFile = () => process.env.CMO_ENV || path.join(ROOT, '.env');
let lastRead = '';

/** True when the name has a value in .env itself, not just on the machine. */
export const inEnvFile = (name) => inFile.has(name);

/** Puts values on their own lines in .env and leaves everything else as it is. */
export function saveEnv(values, file = envFile()) {
  let text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '') : '';
  for (const [name, value] of Object.entries(values)) {
    const line = new RegExp(`^[ \\t]*${name}[ \\t]*=.*$`, 'm');
    text = line.test(text) ? text.replace(line, () => `${name}=${value}`) : `${text.replace(/\s*$/, '\n')}${name}=${value}\n`;
  }
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, text, { mode: 0o600 });
  fs.renameSync(temp, file);
  loadEnv(file);
}

/**
 * Non-empty values in .env override the machine's environment on purpose.
 * Cheap to call often: the file is only read again after it was saved.
 */
export function loadEnv(file = envFile()) {
  const stat = fs.statSync(file, { throwIfNoEntry: false });
  const stamp = `${file}:${stat?.mtimeMs}:${stat?.size}`;
  if (stamp === lastRead) return;
  lastRead = stamp;
  const values = {};
  for (const line of stat ? fs.readFileSync(file, 'utf8').replace(/^﻿/, '').split(/\r?\n/) : []) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    const value = m?.[2].replace(/^(['"])(.*)\1$/, '$2').trim();
    if (value) values[m[1]] = value;
  }
  for (const name of inFile) if (!(name in values)) { if (machine[name] == null) delete process.env[name]; else process.env[name] = machine[name]; }
  Object.assign(process.env, values);
  inFile = new Set(Object.keys(values));
}
