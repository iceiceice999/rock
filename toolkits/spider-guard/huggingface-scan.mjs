const HUB = 'https://huggingface.co';
const MAX_PAGES = 12;
const PAGE_SIZE = 50;
const MAX_PAGE_BYTES = 1024 * 1024;
const HUB_SCAN_FILE_LIMIT = 2_000_000_000;
const DETECTIONS = new Set(['unsafe', 'infected', 'malicious', 'suspicious']);
const UNVERIFIED = Object.freeze({ status: 'unverified' });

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

function nextPage(link, first) {
  const links = [...link.matchAll(/<([^<>]*)>\s*;\s*rel="next"/g)];
  if (links.length !== 1) throw new Error('HUB_SCAN_PAGINATION');
  const next = new URL(links[0][1], first);
  if (next.origin !== HUB || next.username || next.password || next.hash || next.pathname !== first.pathname ||
    next.searchParams.get('expand') !== 'true' || next.searchParams.get('recursive') !== 'true' ||
    next.searchParams.getAll('expand').length !== 1 || next.searchParams.getAll('recursive').length !== 1 ||
    next.searchParams.get('limit') !== String(PAGE_SIZE) || next.searchParams.getAll('limit').length !== 1 ||
    next.searchParams.getAll('cursor').length !== 1 || !next.searchParams.get('cursor') ||
    [...next.searchParams.keys()].some(key => !['expand', 'recursive', 'limit', 'cursor'].includes(key))) {
    throw new Error('HUB_SCAN_PAGINATION');
  }
  return next;
}

/** Read Hub file scan metadata for an immutable revision without retrieving file contents. */
export async function inspectHuggingFaceRevision({ kind, repository, commit, paths, fetcher = fetch, signal }) {
  if (!['spaces', 'models', 'datasets'].includes(kind) || !/^[a-z0-9_][a-z0-9_.-]*\/[a-z0-9_][a-z0-9_.-]*$/i.test(repository) ||
    !/^[a-f0-9]{40}$/.test(commit)) return UNVERIFIED;
  if (paths?.length > MAX_PAGES * PAGE_SIZE) return { status: 'too_large' };
  const first = new URL(`/api/${kind}/${repository}/tree/${commit}?recursive=true&expand=true&limit=${PAGE_SIZE}`, HUB);
  const timeout = AbortSignal.timeout(20_000);
  const scanSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let url = first, unverified = false, oversizedFile = false;
  const files = new Set(), visited = new Set();
  try {
    for (let page = 0; page < MAX_PAGES; page++) {
      scanSignal.throwIfAborted();
      if (visited.has(url.href)) return UNVERIFIED;
      visited.add(url.href);
      const response = await fetcher(url.href, {
        redirect: 'manual',
        credentials: 'omit',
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
        if (security && typeof security === 'object' &&
          (DETECTIONS.has(security.status) || Object.values(security).some(scan => DETECTIONS.has(scan?.status)))) {
          return { status: 'blocked' };
        }
        if (security?.status !== 'safe' || security?.avScan?.status !== 'safe' ||
          !Number.isSafeInteger(entry.size) || entry.size < 0) unverified = true;
        if (entry.size >= HUB_SCAN_FILE_LIMIT) oversizedFile = true;
      }
      const link = response.headers.get('link');
      if (link) {
        url = nextPage(link, first);
        if (page + 1 === MAX_PAGES) return { status: 'too_large' };
        continue;
      }
      if (oversizedFile) return { status: 'too_large' };
      const expected = paths && new Set(paths);
      if (unverified || !files.size || (expected && (paths.length !== files.size || expected.size !== files.size || [...expected].some(path => !files.has(path))))) {
        return UNVERIFIED;
      }
      scanSignal.throwIfAborted();
      return { status: 'passed', provider: 'huggingface-hub', commit, files: files.size };
    }
  } catch {
    signal?.throwIfAborted();
  }
  return UNVERIFIED;
}

export function huggingFaceScanMessage(status) {
  if (status === 'blocked') return 'Spider が Hugging Face のマルウェア検査で危険と判定されたファイルを確認しました。';
  if (status === 'too_large') return '配布元のファイル容量または件数がマルウェア検査の上限を超えています。';
  return 'Spider が Hugging Face のマルウェア検査結果を確認できません。時間をおいて再試行してください。';
}
