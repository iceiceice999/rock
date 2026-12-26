export type HuggingFaceRepositoryKind = 'spaces' | 'models' | 'datasets';

export type HuggingFaceScanReceipt = {
  status: 'passed';
  provider: 'huggingface-hub';
  scope: 'hub-repository-files';
  commit: string;
  files: number;
};

export type HuggingFaceScanStop = { status: 'blocked' | 'unverified' | 'too_large' };

export function huggingFaceRevisionCommit(options: {
  kind: HuggingFaceRepositoryKind;
  repository: string;
  fetcher?: typeof fetch;
  signal?: AbortSignal;
}): Promise<string | null>;

export function inspectHuggingFaceRevision(options: {
  kind: HuggingFaceRepositoryKind;
  repository: string;
  commit: string;
  paths?: readonly string[];
  fetcher?: typeof fetch;
  signal?: AbortSignal;
}): Promise<HuggingFaceScanReceipt | HuggingFaceScanStop>;

/** The message for files whose scan result the Hub has not published. */
export const HUGGING_FACE_SCAN_WAITING: string;

export function huggingFaceScanMessage(scan: HuggingFaceScanStop | HuggingFaceScanStop['status']): string;

export function huggingFaceScanHttpStatus(status: HuggingFaceScanStop['status']): 422 | 503;
