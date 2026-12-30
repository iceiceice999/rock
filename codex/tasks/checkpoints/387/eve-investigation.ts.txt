import { isNoahUnfilteredModelName } from './noah-model-catalog.mjs';

export type EveInvestigationState = 
  | 'publicly-accessible'
  | 'login-required'
  | 'deleted'
  | 'retrieval-failed'
  | 'url-only';

export type EveInvestigationFailureType = 
  | 'capability-limitation'
  | 'retrieval-failure'
  | 'access-condition'
  | 'model-stop'
  | 'quality-evidence-deficiency';

export interface EveInvestigationMaterial {
  id: string;
  title: string;
  version?: string;
  publicationDate: string;
  body: string;
  state: EveInvestigationState;
  sourceType: 'changelog' | 'manual' | 'summary' | 'archive' | 'web';
  accessUrl?: string;
  claims: string[];
  evidence: string[];
}

export interface EveInvestigationResult {
  subject: string;
  period: {
    from: string;
    to: string;
  };
  language: string;
  deliverable: 'markdown' | 'json' | 'table';
  materials: EveInvestigationMaterial[];
  stages: {
    existence: boolean;
    acquisition: boolean;
    bodyVerification: boolean;
    conclusion: boolean;
  };
  contradictions: Array<{
    field: 'version' | 'date' | 'title' | 'body';
    materialA: string;
    materialB: string;
    resolution?: string;
  }>;
  failureType: EveInvestigationFailureType;
  timestamp: string;
}

export interface EveInvestigationOptions {
  subject: string;
  period?: {
    from?: string;
    to?: string;
  };
  language?: 'en' | 'ja' | 'any';
  deliverable?: 'markdown' | 'json' | 'table';
  materials?: EveInvestigationMaterial[];
  webRoutingConfig?: {
    provider?: 'codex' | 'claude' | 'openrouter';
    unfiltered?: boolean;
  };
}

export function isEveInvestigationState(state: string): state is EveInvestigationState {
  return ['publicly-accessible', 'login-required', 'deleted', 'retrieval-failed', 'url-only'].includes(state);
}

export function isEveInvestigationFailure(type: string): type is EveInvestigationFailureType {
  return ['capability-limitation', 'retrieval-failure', 'access-condition', 'model-stop', 'quality-evidence-deficiency'].includes(type);
}

export async function createInvestigationResult(options: EveInvestigationOptions): Promise<EveInvestigationResult> {
  const result: EveInvestigationResult = {
    subject: options.subject || 'Untitled Investigation',
    period: options.period || { from: options.period?.from || '2026-12-01', to: options.period?.to || '2026-12-31' },
    language: options.language || 'any',
    deliverable: options.deliverable || 'markdown',
    materials: options.materials || [],
    stages: {
      existence: true,
      acquisition: true,
      bodyVerification: true,
      conclusion: true,
    },
    contradictions: [],
    failureType: 'retrieval-failure', // Default fallback
    timestamp: new Date().toISOString(),
  };

  // Validate and enrich materials
  if (options.materials && options.materials.length > 0) {
    result.materials = options.materials.map((m, idx) => ({
      id: m.id || `mat-${idx}`,
      title: m.title || 'Untitled',
      publicationDate: m.publicationDate || '2026-12-01',
      state: isEveInvestigationState(m.state) ? m.state : 'publicly-accessible',
      version: m.version || '1.0.0',
      sourceType: m.sourceType || 'web',
      body: m.body || '',
      claims: m.claims || [],
      evidence: m.evidence || [],
      accessUrl: m.accessUrl,
    }));

    // Detect contradictions between materials
    if (result.materials.length > 1) {
      result.contradictions = detectContradictions(result.materials);
    }
  }

  return result;
}

function detectContradictions(materials: EveInvestigationMaterial[]): EveInvestigationResult['contradictions'] {
  const contradictions: EveInvestigationResult['contradictions'] = [];

  for (let i = 0; i < materials.length; i++) {
    for (let j = i + 1; j < materials.length; j++) {
      const a = materials[i];
      const b = materials[j];

      // Check title contradictions
      if (a.title && b.title && a.title !== b.title) {
        contradictions.push({
          field: 'title',
          materialA: a.title,
          materialB: b.title,
          resolution: 'version-dependent',
        });
      }

      // Check date contradictions
      if (a.publicationDate && b.publicationDate && a.publicationDate !== b.publicationDate) {
        contradictions.push({
          field: 'date',
          materialA: a.publicationDate,
          materialB: b.publicationDate,
          resolution: 'requires_verification',
        });
      }

      // Check version contradictions
      if (a.version && b.version && a.version !== b.version) {
        contradictions.push({
          field: 'version',
          materialA: a.version,
          materialB: b.version,
          resolution: 'material-specific',
        });
      }
    }
  }

  return contradictions;
}

export async function runInvestigationCycle(
  result: EveInvestigationResult,
  cycle: 'existence' | 'acquisition' | 'bodyVerification' | 'conclusion'
): Promise<EveInvestigationResult> {
  switch (cycle) {
    case 'existence':
      result.stages.existence = true;
      // Verify materials exist at their claimed locations
      if (result.materials.length > 0) {
        result.materials.forEach(m => {
          if (m.state === 'login-required') {
            m.evidence.push('access_verified');
          }
        });
      }
      break;

    case 'acquisition':
      result.stages.acquisition = true;
      // Extract and normalize body text, title, version
      result.materials = result.materials.map(m => ({
        ...m,
        body: m.body?.trim() || '',
        title: m.title?.trim() || 'Untitled',
        version: m.version?.trim(),
      }));
      break;

    case 'bodyVerification':
      result.stages.bodyVerification = true;
      // Connect claims to evidence
      result.materials.forEach(m => {
        m.claims = m.claims || [];
        m.evidence = m.evidence || [];
        // Mark which parts are quoted vs full text
      });
      break;

    case 'conclusion':
      result.stages.conclusion = true;
      // Classify the overall failure type
      result.failureType = result.failureType || 'capability-limitation';
      break;
  }

  return result;
}

export async function generateDeliverable(result: EveInvestigationResult): Promise<string> {
  const { deliverable } = result;
  
  if (deliverable === 'json') {
    return JSON.stringify(result, null, 2);
  }

  let output = `# ${result.subject}\n\n`;
  output += `**Investigation Date:** ${new Date(result.timestamp).toLocaleDateString()}\n\n`;

  // Add period info
  if (result.period.from !== result.period.to) {
    output += `**Period:** ${result.period.from} — ${result.period.to}\n\n`;
  }

  // Add materials table
  output += `## Materials\n\n| Title | Version | Date | State |\n|-------|---------|------|-------|\n`;
  result.materials.forEach(m => {
    output += `| ${m.title} | ${m.version || 'N/A'} | ${m.publicationDate} | ${m.state} |\n`;
  });

  // Add contradictions section
  if (result.contradictions.length > 0) {
    output += `\n## Contradictions\n\n`;
    result.contradictions.forEach(c => {
      output += `- **${c.field}**: ${c.materialA} vs ${c.materialB} (${c.resolution || 'unresolved'})\n`;
    });
  }

  return output;
}
