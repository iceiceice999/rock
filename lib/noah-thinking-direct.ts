import { SequentialThinkingServer } from '@modelcontextprotocol/server-sequential-thinking/dist/lib.js';
import manifest from '@modelcontextprotocol/server-sequential-thinking/package.json' with { type: 'json' };
import { NOAH_CLOUD_PROFILES, noahCloudDigest, type NoahCloudFile } from './noah-cloud-contract.ts';

export const NOAH_THINKING_RUNTIME = 'official-sequential-thinking-direct';
export const NOAH_THINKING_TOOL = 'sequentialthinking';
export const NOAH_THINKING_STEP_LIMIT = 12;

/** Each line is a reviewed tool input. No language model or network is used. */
export function noahThinkingSteps(prompt: string): string[] | null {
  const steps = prompt.split(/\r\n|\n|\r/u).map(line =>
    line.trim().replace(/^(?:[・*-]\s+|\d{1,2}[.)、]\s*)/u, '').trim(),
  ).filter(Boolean);
  return steps.length > 0 && steps.length <= NOAH_THINKING_STEP_LIMIT ? steps : null;
}

export async function runNoahThinking(steps: readonly string[]): Promise<{ text: string; file: NoahCloudFile }> {
  const definition = NOAH_CLOUD_PROFILES.thinking;
  if (manifest.name !== definition.package || manifest.version !== definition.version)
    throw Error('official_version_mismatch');
  const tool = new SequentialThinkingServer();
  // The pinned npm implementation has a per-instance logging switch. Verify it
  // before giving the server any user text, with no shared process mutation.
  if (typeof Reflect.get(tool, 'disableThoughtLogging') !== 'boolean'
    || !Reflect.set(tool, 'disableThoughtLogging', true)
    || Reflect.get(tool, 'disableThoughtLogging') !== true)
    throw Error('official_logging_switch_unavailable');

  const operations = [];
  for (const [index, thought] of steps.entries()) {
    const args = { thought, thoughtNumber: index + 1, totalThoughts: steps.length, nextThoughtNeeded: index + 1 < steps.length };
    const response = tool.processThought(args);
    const text = response.content[0]?.text;
    if (response.isError || typeof text !== 'string') throw Error('official_tool_failed');
    const result = JSON.parse(text);
    if (result.thoughtNumber !== args.thoughtNumber || result.totalThoughts !== args.totalThoughts
      || result.nextThoughtNeeded !== args.nextThoughtNeeded || result.thoughtHistoryLength !== args.thoughtNumber)
      throw Error('official_tool_result_mismatch');
    const [inputSha256, resultSha256] = await Promise.all([noahCloudDigest(JSON.stringify(args)), noahCloudDigest(text)]);
    operations.push({ name: NOAH_THINKING_TOOL, ok: true, inputSha256, resultSha256 });
  }
  const receipt = JSON.stringify({
    profile: 'thinking', version: definition.version, distribution: definition.sha256,
    runtime: NOAH_THINKING_RUNTIME, operations,
  });
  return {
    text: steps.map((step, index) => `${index + 1}. ${step}`).join('\n'),
    file: { name: 'noah-execution.json', base64: btoa(receipt), bytes: receipt.length, sha256: await noahCloudDigest(receipt) },
  };
}
