// Hub tree entries built from the saved public responses in huggingface-hub-samples.json.
// Tests replay these entries and never contact the Hub.
import { readFileSync } from 'node:fs';

export const hubSamples = JSON.parse(readFileSync(new URL('./huggingface-hub-samples.json', import.meta.url), 'utf8'));

const saved = (tree, path) => structuredClone(tree.body.find(entry => entry.path === path));
const templates = {
  safe: () => saved(hubSamples.spaceTree, 'app.py'),
  unsafe: () => saved(hubSamples.malwareExampleTree, 'eicar_test_file'),
  caution: () => saved(hubSamples.malwareExampleTree, 'build_pickles.py'),
};

/**
 * One Hub tree entry for `path`. `safe`, `unsafe` and `caution` reuse saved entries.
 * Any other status marks every scanner with that status, and `null` removes the scan
 * result. No saved sample exists for a file that the Hub has not scanned yet.
 */
export function hubEntry(path, scan = 'safe', size) {
  const entry = (templates[scan] ?? templates.safe)();
  entry.path = path;
  if (size !== undefined) entry.size = size;
  if (scan === null) entry.securityFileStatus = null;
  else if (!templates[scan]) {
    entry.securityFileStatus = Object.fromEntries(Object.entries(entry.securityFileStatus)
      .map(([key, value]) => [key, key === 'status' ? scan : { ...value, status: scan }]));
  }
  return entry;
}

/** A Hub tree page. `scans` and `sizes` change single paths; other files keep the saved clean entry. */
export function hubTree(paths, scans = {}, sizes = {}) {
  return paths.map(path => hubEntry(path, Object.hasOwn(scans, path) ? scans[path] : 'safe', sizes[path]));
}
