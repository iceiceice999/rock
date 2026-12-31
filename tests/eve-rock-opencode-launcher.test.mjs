import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const root = new URL('../toolkits/avokado-llm/rock-opencode/', import.meta.url);
const cmd = readFileSync(new URL('Rock-OpenCode-RTX5080.cmd', root), 'ascii').replaceAll('\r\n','\n');
const guide = readFileSync(new URL('README.md', root), 'utf8');

function ordered(...parts) {
  let at = -1;
  for (const part of parts) {
    at = cmd.indexOf(part, at + 1);
    assert.notEqual(at, -1, part);
  }
}

void test('launcher explains the unfiltered model and requires a fresh, explicit choice before any setup', () => {
  assert.ok(guide.includes('Huihui-Qwen3.5-9B-abliterated'));
  assert.ok(guide.includes('無検閲') && guide.includes('YES'));
  ordered('Unfiltered local model: $modelName', 'SHA-256: $modelHash', 'Safeguards are reduced',
    '[Console]::IsInputRedirected -or (Read-Host', "-cne 'YES'", "throw 'Model use was not approved.",
    'New-Item -ItemType Directory -Force -Path $root, $configHome',
    'Get-VerifiedDownload $modelUrl', 'Start-Process -FilePath $llama');
});

void test('check mode returns before setup and cannot install software or start a server', () => {
  assert.ok(cmd.includes('if /I "%~1"=="--check"'));
  const block = cmd.split('if ($CheckOnly) {');
  assert.equal(block.length, 2);
  const check = block[1].split('\n}')[0];
  assert.match(check, /Get-Sha256 \$ModelPath/u);
  assert.match(check, /\n    return$/u);
  assert.doesNotMatch(check, /Get-VerifiedDownload|New-Item|Start-Process|WriteAllText|Read-Host/u);
  ordered('if ($CheckOnly) {', 'Model verified.', 'return', 'Unfiltered local model:');
});

void test('existing model bytes and the server identity are checked even with a saved path', () => {
  assert.doesNotMatch(cmd, /\$stamp\.(?:modified|sha256)/u);
  ordered('$model = Get-Item', '(Get-Sha256 $model.FullName) -ne $modelHash',
    '$modelAlias = "huihui-$modelHash"', '$connections[0].OwningProcess -ne $ExpectedPid',
    '$proc.ExecutablePath -ne $llama', '$proc.CommandLine.EndsWith($expectedArgs',
    'Assert-LocalServer $owner.Id', 'if ($modelId -cne $modelAlias)',
    'Assert-LocalServer $processId', 'Assert-LocalServer $processId', '& $openCode --standalone');
});

void test('cleanup covers startup failures and normal exit, and never takes ownership of an existing listener', () => {
  ordered('$server = $null\ntry {', 'if ($listener)', 'Assert-LocalServer $owner.Id', '} else {',
    '$server = Start-Process -FilePath $llama', '-PassThru', '$deadline =', 'Assert-LocalServer $processId',
    '& $openCode --standalone', 'Pop-Location', '\n} finally {', 'if ($null -ne $server)',
    'if (-not $server.HasExited)', '$server.Kill()', '$server.WaitForExit(10000)', '$server.Dispose()');
  assert.deepEqual(cmd.match(/\$server\s*=\s*[^\s]+/gu), ['$server = $null', '$server = Start-Process']);
  assert.doesNotMatch(cmd, /Stop-Process|taskkill|\$owner\.Kill/u);
  assert.ok(guide.includes('起動前から動いていたサーバーは停止しません'));
});
