// Spider reads the Hugging Face Hub's own scan result for every file of one
// fixed commit before Noah uses that repository. It reads metadata only: no
// file contents, no credentials and no repository code. A pass covers the Hub
// repository files. It is not an antivirus guarantee for a running Space.
//
// Field names follow the Hub tree API with expand=true, as the official clients
// read it (huggingface_hub RepoFile, huggingface.js listFiles): each file has
// securityFileStatus.status and per-scanner objects such as avScan and
// pickleImportScan, each with its own status.
const HUB = 'https://huggingface.co';
const KINDS = new Set(['spaces', 'models', 'datasets']);
const REPOSITORY = /^[a-z0-9_][a-z0-9_.-]*\/[a-z0-9_][a-z0-9_.-]*$/i;
const COMMIT = /^[a-f0-9]{40}$/;
const PAGE_SIZE = 50; // The Hub returns 50 entries per page with expand=true.
const MAX_PAGES = 12;
const MAX_PAGE_BYTES = 1024 * 1024;
const HUB_SCAN_FILE_LIMIT = 2_000_000_000; // The Hub malware scanner covers files smaller than 2 GB.
const FINDINGS = new Set(['unsafe', 'suspicious', 'caution']); // Verdicts seen in Hub responses.
const BLOCKED = Object.freeze({ status: 'blocked' });
const UNVERIFIED = Object.freeze({ status: 'unverified' });
// The Hub answered for every file, and at least one file has no scan result yet.
// Callers get the same closed gate as UNVERIFIED; only the explanation differs.
// On 2026-12-26 the Hub omitted securityFileStatus for every repository tried,
// although the answers saved on 2026-12-04 had it. Its repository-level
// /scan answer is not a substitute: it says scansDone within
// seconds of a push, names no commit and does not say which files were read.
const WAITING = Object.freeze({ status: 'unverified' });
const TOO_LARGE = Object.freeze({ status: 'too_large' });

async function readPage(response) {
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > MAX_PAGE_BYTES) {
    await response.body?.cancel();
    throw new Error('HUB_SCAN_RESPONSE');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let body = '', bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(body + decoder.decode());
      bytes += value.byteLength;
      if (bytes > MAX_PAGE_BYTES) throw new Error('HUB_SCAN_LIMIT');
      body += decoder.decode(value, { stream: true });
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

// Follow only the Hub's own cursor link for the same tree and the same query.
function nextPage(link, first) {
  const links = [...link.matchAll(/<([^<>]*)>\s*;\s*rel="next"/g)];
  if (links.length !== 1) throw new Error('HUB_SCAN_PAGINATION');
  const next = new URL(links[0][1], first);
  const keys = [...next.searchParams.keys()];
  if (next.origin !== HUB || next.username || next.password || next.hash || next.pathname !== first.pathname ||
    keys.length !== 4 || new Set(keys).size !== 4 || next.searchParams.get('expand') !== 'true' ||
    next.searchParams.get('recursive') !== 'true' || next.searchParams.get('limit') !== String(PAGE_SIZE) ||
    !next.searchParams.get('cursor')) {
    throw new Error('HUB_SCAN_PAGINATION');
  }
  return next;
}

const noResultYet = scan => scan === undefined || scan === null || scan.status === 'unscanned' || scan.status === 'queued';

// Only the aggregate or the antivirus result is missing. A scanner that failed or answered with an unknown status is not a wait.
function onlyWaits(security) {
  if (security === undefined || security === null) return true;
  if (!noResultYet(security) && !(security.status === 'safe' && noResultYet(security.avScan))) return false;
  return Object.values(security).every(scan => !scan || typeof scan !== 'object' || scan.status === 'safe' || noResultYet(scan));
}

function reportsFinding(security) {
  if (!security || typeof security !== 'object') return false;
  return FINDINGS.has(security.status) ||
    Object.values(security).some(scan => scan && typeof scan === 'object' && FINDINGS.has(scan.status));
}

/** Pin the commit that the main revision points to now. Null when the Hub does not answer clearly. */
export async function huggingFaceRevisionCommit({ kind, repository, fetcher = fetch, signal } = {}) {
  if (!KINDS.has(kind) || typeof repository !== 'string' || !REPOSITORY.test(repository)) return null;
  try {
    const response = await fetcher(`${HUB}/api/${kind}/${repository}/revision/main`, {
      redirect: 'manual',
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000),
      headers: { Accept: 'application/json' },
    });
    const info = await readPage(response);
    return info && typeof info.sha === 'string' && COMMIT.test(info.sha) ? info.sha : null;
  } catch {
    signal?.throwIfAborted();
    return null;
  }
}

/** Check every file of an immutable revision against the Hub scan results. */
export async function inspectHuggingFaceRevision({ kind, repository, commit, paths, fetcher = fetch, signal } = {}) {
  if (!KINDS.has(kind) || typeof repository !== 'string' || !REPOSITORY.test(repository) ||
    typeof commit !== 'string' || !COMMIT.test(commit) ||
    (paths !== undefined && (!Array.isArray(paths) || paths.some(path => typeof path !== 'string' || !path)))) return UNVERIFIED;
  if (paths && paths.length > MAX_PAGES * PAGE_SIZE) return TOO_LARGE;
  const first = new URL(`/api/${kind}/${repository}/tree/${commit}?recursive=true&expand=true&limit=${PAGE_SIZE}`, HUB);
  const timeout = AbortSignal.timeout(20_000);
  const scanSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const files = new Set(), visited = new Set();
  let url = first, unverified = false, waiting = false, oversized = false;
  try {
    for (let page = 0; page < MAX_PAGES; page++) {
      scanSignal.throwIfAborted();
      visited.add(url.href);
      const response = await fetcher(url.href, {
        redirect: 'manual',
        signal: scanSignal,
        headers: { Accept: 'application/json' },
      });
      const entries = await readPage(response);
      if (!Array.isArray(entries)) return UNVERIFIED;
      for (const entry of entries) {
        if (entry?.type === 'directory') continue;
        if (entry?.type !== 'file' || typeof entry.path !== 'string' || !entry.path || files.has(entry.path)) {
          unverified = true;
          continue;
        }
        files.add(entry.path);
        const security = entry.securityFileStatus;
        if (reportsFinding(security)) return BLOCKED;
        if (security?.status !== 'safe' || security?.avScan?.status !== 'safe') {
          if (onlyWaits(security)) waiting = true;
          else unverified = true;
        }
        if (!Number.isSafeInteger(entry.size) || entry.size < 0) unverified = true;
        else if (entry.size >= HUB_SCAN_FILE_LIMIT) oversized = true;
      }
      const link = response.headers.get('link');
      if (!link) {
        if (oversized) return TOO_LARGE;
        const expected = paths && new Set(paths);
        if (unverified || !files.size || (expected && (expected.size !== paths.length || expected.size !== files.size ||
          [...expected].some(path => !files.has(path))))) return UNVERIFIED;
        if (waiting) return WAITING;
        scanSignal.throwIfAborted();
        return { status: 'passed', provider: 'huggingface-hub', scope: 'hub-repository-files', commit, files: files.size };
      }
      url = nextPage(link, first);
      if (visited.has(url.href)) return UNVERIFIED;
    }
    return TOO_LARGE;
  } catch {
    signal?.throwIfAborted();
    return UNVERIFIED;
  }
}

export const HUGGING_FACE_SCAN_WAITING = 'Hugging Face が、この版のファイルのマルウェア検査の結果を返していません（検査の結果待ち）。結果を確認できるまで、Spider が使用を止めました。時間をおいて再試行してください。';

const MESSAGES = {
  blocked: 'Hugging Face のマルウェア検査で、この版に危険または要注意と判定されたファイルがあります。Spider が使用を止めました。',
  too_large: 'この版は、ファイルの大きさ（2 GB 以上は Hugging Face の検査の対象外）か、ファイルの一覧（Spider の照合は 600 件まで）が上限を超えています。Spider が使用を止めました。',
  unverified: 'この版の全部のファイルについて、Hugging Face のマルウェア検査の結果を確認できません。Spider が使用を止めました。時間をおいて再試行してください。',
};

/** Takes the outcome itself, or only its status. Only the outcome can tell a missing result from an unreadable answer. */
export function huggingFaceScanMessage(scan) {
  if (scan === WAITING) return HUGGING_FACE_SCAN_WAITING;
  return MESSAGES[scan?.status ?? scan] ?? MESSAGES.unverified;
}

// A pending or unreachable scan can change; a finding or a limit cannot.
export function huggingFaceScanHttpStatus(status) {
  return status === 'unverified' ? 503 : 422;
}
