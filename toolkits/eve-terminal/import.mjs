// Regenerate from a local checkout of the revision listed in README.md.
// Keep original drawing code and line comments, omitting the upstream CLI,
// command runners, file readers, network and raw-terminal event loops.
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

const source = process.argv[2];
const output = new URL('./kit/', import.meta.url);
const seen = new Set();
const pure = new Set(['path', 'string_decoder', 'zlib']);
function include(file) {
  if (seen.has(file)) return;
  seen.add(file);
  const input = join(source, file);
  const target = new URL(file, output);
  if (!file.endsWith('.js')) return copyFileSync(input, target);
  const code = readFileSync(input, 'utf8');
  const ast = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const changes = [];
  function replace(node, text) { changes.push([node.getStart(), node.end, text]); }
  function visit(node) {
    if (ts.isStringLiteral(node) && node.text.length > 10000 && /^[a-zA-Z0-9+/=]+$/.test(node.text)) {
      return replace(node, node.text.match(/.{1,120}/g).map(part => JSON.stringify(part)).join(' +\n    '));
    }
    if (ts.isIdentifier(node) && node.text === 'globalThis') return replace(node, '{}');
    // The board only renders structured data. Leave out the upstream stdin parser.
    if (ts.isVariableDeclaration(node) && node.name.getText() === 'boardLine') return replace(node.initializer, 'undefined');
    if (ts.isVariableDeclaration(node) && node.name.getText() === 'SHELL') return replace(node.initializer, "''");
    if (ts.isIfStatement(node) && node.expression.getText().includes('require.main')) return replace(node, '');
    if (ts.isFunctionLike(node) && node.body && !ts.isParenthesizedExpression(node.parent) && node.name?.getText() !== 'stackKit') {
      const text = node.getText();
      if (node.name?.getText() === 'main' ||
        /\b(?:fs|os)\.|\bfetch\(|require\(['"](?:child_process|tty|readline|fs|os|net|https|crypto)['"]\)|process\.(?:std(?:in|out|err)|argv|exit|on\()|\b(?:setInterval|setTimeout)\(/.test(text)) {
        return replace(node.body, "{ throw Error('Unavailable in Eve'); }");
      }
    }
    if (ts.isCallExpression(node) && node.expression.getText() === 'require') {
      const name = node.arguments[0].text;
      if (name.startsWith('./')) include(name.slice(2));
      else if (!pure.has(name)) return replace(node, 'undefined');
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  let result = code;
  for (const [start, end, text] of changes.reverse()) result = result.slice(0, start) + text + result.slice(end);
  // Use a twinkling star as Eve's dot collector.
  if (file === 'bars.js') result = result.replaceAll('pacman', 'starlight').replaceAll("'C', 1", "'✦', 1").replace("'C' : 'c'", "'✦' : '·'");
  writeFileSync(target, result.replace(/^#!.*\n/, '').replace(/[ \t]+$/gm, '').trimEnd() + '\n');
}
include('LICENSE');
include('index.js');
