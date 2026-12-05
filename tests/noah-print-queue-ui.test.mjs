import { japaneseNoahLocale } from './fixtures/noah/locale.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as record from '../toolkits/noah-print-queue/record.mjs';

const compile = (file) =>
  ts.transpileModule(readFileSync(new URL(`../components/${file}`, import.meta.url), 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
const jsx = (type, props) => type === japaneseNoahLocale.NoahText ? type(props) : ({ type, props });
function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return tree && typeof tree === 'object' ? [tree, ...nodes(tree.props?.children)] : [];
}
const text = (tree) =>
  nodes(tree)
    .flatMap((node) => [node.props?.children].flat())
    .filter((child) => typeof child === 'string' || typeof child === 'number')
    .join('');

function load(file, extra = {}) {
  const calls = [];
  const exports = {};
  const stub = (name) => (...args) => {
    calls.push([name, ...args]);
    return Promise.resolve({});
  };
  runInNewContext(compile(file), {
    exports,
    URL,
    Blob,
    setTimeout,
    fetch: (...args) => {
      calls.push(['fetch', ...args]);
      throw new Error('rendering must not send requests');
    },
    require(name) {
      if (name === '@/components/noah-locale' || name === './noah-locale') return japaneseNoahLocale;
      if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'fragment' };
      if (name === 'react') return { useState: (value) => [typeof value === 'function' ? value() : value, () => {}], useMemo: (make) => make() };
      if (name === '@/lib/device') return { connectDevice: stub('connectDevice'), deviceToken: () => '' };
      if (name === '@/lib/mcp-hub')
        return {
          connectMcp: stub('connectMcp'),
          executeApprovedMcpTool: stub('executeApprovedMcpTool'),
          listMcpConnections: stub('listMcpConnections'),
          prepareMcpTool: stub('prepareMcpTool'),
        };
      if (name === '@/toolkits/noah-print-queue/record.mjs') return record;
      if (name.endsWith('.module.css')) return { default: new Proxy({}, { get: (_, key) => String(key) }) };
      if (extra[name]) return extra[name];
      throw new Error(`unexpected import ${name}`);
    },
  });
  return { component: exports.default, exports, calls };
}

void test('the print-queue panel starts with setup guidance and one connect button, and sends nothing while rendering', () => {
  const { component, calls } = load('noah-print-queue-recovery.tsx');
  const tree = component();
  const all = nodes(tree);
  const buttons = all.filter((node) => node.type === 'button');
  assert.equal(buttons.length, 1);
  assert.match(text(buttons[0]), /このPCを接続/);
  assert.equal(buttons[0].props.className, 'primary');
  const words = text(tree);
  assert.match(words, /Sky MCP 接続/);
  assert.match(words, /印刷キューの復旧/);
  assert.match(words, /スマホからは PC の CUPS に届きません/);
  assert.ok(all.some((node) => node.type === 'a' && node.props.href === '/toolkits/sky-mcp-connector.zip'));
  assert.deepEqual(calls, [], 'no connector call, approval or request happens on render');
});

void test('every status the agent returns reads as words in the record steps, not as a code', () => {
  const { exports } = load('noah-print-queue-recovery.tsx');
  const source = readFileSync(new URL('../toolkits/noah-print-queue/recovery.mjs', import.meta.url), 'utf8');
  // Statuses written as `status: '…'`, plus the ones the agent computes into a variable first.
  const computed = ['repaired', 'not-repaired', 'canceled', 'not-canceled', 'printed', 'still-queued', 'queue-stopped-again', 'aborted', 'print-rejected', 'state-changed', 'permission-denied', 'command-failed'];
  for (const status of computed) assert.ok(source.includes(`'${status}'`), `${status} is still a status of the agent`);
  const statuses = new Set([...[...source.matchAll(/status: '([a-z-]+)'/g)].map((match) => match[1]), ...computed]);
  assert.ok(statuses.size >= 20);
  for (const status of statuses) {
    const words = exports.stepStatusText('repair', status);
    assert.doesNotMatch(words, /[a-z]/, `${status} has words on Noah`);
  }
  assert.equal(exports.stepStatusText('cancel', 'canceled'), '消した');
  assert.equal(exports.stepStatusText('test-print', 'canceled'), '取り消された');
  assert.equal(exports.stepStatusText('diagnose', null), '—');
});

void test('the Noah detail names the verified platform, the unverified one and the safety rules', () => {
  const guided = (props) => ({ type: 'NoahGuidedDetail', props });
  const { component } = load('noah-print-queue-detail.tsx', {
    './noah-guided-detail': { default: guided },
    './noah-print-queue-recovery': { default: 'NoahPrintQueueRecovery' },
  });
  const detail = component();
  assert.equal(detail.props.id, record.AGENT_ID);
  assert.ok(detail.props.facts.some((fact) => /Linux の本物の CUPS で受入済み/.test(fact)));
  assert.ok(detail.props.facts.includes('Mac は未確認'));
  assert.equal(detail.props.workspace.id, 'noah-print-queue');
  assert.ok(detail.props.safety.some((line) => /紙・カバー・ファームウェアに触れません/.test(line)));
  assert.ok(detail.props.safety.some((line) => /確認の文が無いと動きません/.test(line)));
  const links = nodes(detail.props.children).filter((node) => node.type === 'a').map((node) => node.props.href);
  assert.ok(links.some((href) => href.endsWith('docs/noah/device-repair-records/2026-12-04-print-queue-recovery-linux.json')));
});
