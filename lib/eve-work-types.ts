import type { Comparison, Row } from './eve-work-compare.ts';

export type EveWorkPlan = {
  planId: string;
  planDigest: string;
  expiresAt: string;
  rows: Row[];
  remaining: number;
};

export type EveWorkView = {
  jobId: string;
  revision: number;
  rows: Row[];
  state: 'queued' | 'running' | 'completed' | 'partial' | 'failed' | 'stopping' | 'stopped';
  processed: number;
  createdAt: string;
  updatedAt: string;
  results: Comparison[];
  csv?: string;
  error?: string;
};

export type EveCloudWork = {
  schema: 'eve.cloud-work/1';
  planId: string;
  planDigest: string;
  rows: Row[];
  state: EveWorkView['state'];
  deadline: number;
  results: Comparison[];
  receipt?: {
    verified: number;
    chargeMinor: 0;
    fileSha256: string;
    reader: 'public-html' | 'browser';
    compute: 'worker' | 'sandbox';
  };
  csv?: string;
  error?: string;
};
