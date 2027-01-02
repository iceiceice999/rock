import { readFileSync, mkdirSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { randomUUID } from 'node:crypto';

const settings = env => join(env.XDG_CONFIG_HOME || join(env.HOME || homedir(), '.config'), 'eve', 'terminal.json');
export function preference(env) {
  try {
    const value = JSON.parse(readFileSync(settings(env), 'utf8')).wait;
    return typeof value === 'string' ? value : undefined;
  } catch {
    return undefined;
  }
}
export function savePreference(env, wait) {
  const file = settings(env);
  mkdirSync(dirname(file), { recursive:true, mode:0o700 });
  const temp = file + '.' + randomUUID();
  writeFileSync(temp, JSON.stringify({wait}) + '\n', {flag:'wx', mode:0o600});
  try { renameSync(temp, file); }
  catch (error) { unlinkSync(temp); throw error; }
}
