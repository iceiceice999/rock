export type HuggingFaceScanReceipt = {
  status: 'passed';
  provider: 'huggingface-hub';
  commit: string;
  files: number;
};

export function inspectHuggingFaceRevision(options: {
  kind: 'spaces' | 'models' | 'datasets';
  repository: string;
  commit: string;
  paths?: string[];
  fetcher?: typeof fetch;
  signal?: AbortSignal;
}): Promise<HuggingFaceScanReceipt | { status: 'blocked' | 'unverified' | 'too_large' }>;

export function huggingFaceScanMessage(status: 'blocked' | 'unverified' | 'too_large'): string;
