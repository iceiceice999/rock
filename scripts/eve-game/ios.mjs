import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, isAbsolute, join, relative, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { isWorld } from '../../lib/eve-game-world.ts';
import { worldSteps } from './world-check.mjs';

const SOURCE_NAME = 'EveGameApp.swift';
const BUNDLE_ID = 'com.noelle.evegame.localtest';
const BUILD_DIR = 'eve-ios-build';
const TEST_BUILD_DIR = 'eve-ios-test-build';
const TEST_MARKER = 'eve-test-complete';
const SCREENSHOT_NAME = 'eve-ios-launch.png';
const NORMAL_SCREENSHOT_NAME = 'eve-ios-normal-launch.png';
const GENRES = new Set(['action', 'puzzle', 'adventure', 'rhythm']);
const ARCHITECTURES = new Set(['arm64', 'x86_64']);
const COMMAND_TIMEOUT = 180_000;

function text(value) {
  return typeof value === 'string' ? value : '';
}

function commandOutput(result) {
  return text(result?.stdout) + (text(result?.stderr) ? `\n${result.stderr}` : '');
}

function errorText(error) {
  const message = error instanceof Error ? error.message : String(error);
  const stdout = text(error?.stdout);
  const stderr = text(error?.stderr);
  return [message, stdout, stderr].filter(Boolean).join('\n').slice(0, 4000);
}

function stop(ctx, reason) {
  if (typeof ctx?.blocked === 'function') {
    ctx.blocked(reason);
  }
  throw new Error(reason);
}

function assertContext(ctx) {
  if (!ctx || typeof ctx !== 'object') throw new TypeError('ios_adapter_context_required');
  if (typeof ctx.dir !== 'string' || !isAbsolute(ctx.dir)) stop(ctx, 'iOSビルドの作業ディレクトリが絶対パスではありません。');
  if (typeof ctx.run !== 'function') stop(ctx, 'iOSビルドの実行adapterがありません。');
  if (typeof ctx.progress !== 'function') stop(ctx, 'iOSビルドの進捗通知adapterがありません。');
  if (!GENRES.has(ctx.genre) && !isWorld(ctx.genre)) stop(ctx, 'iOSゲーム種類が不正です。');
  if (!ctx.spec || typeof ctx.spec !== 'object') stop(ctx, 'iOSゲーム仕様がありません。');
  if (ctx.spec.test !== 'restart' && ctx.spec.test !== 'boundary') stop(ctx, 'iOS検査方法が不正です。');
  return ctx;
}

function iosRuntime(output) {
  const lines = text(output).split(/\r?\n/);
  const candidates = lines.map(line => {
    const match = line.match(/\biOS\s+([0-9]+(?:\.[0-9]+)*)\b.*?-\s+(com\.apple\.CoreSimulator\.SimRuntime\.iOS-[A-Za-z0-9-]+)/);
    return match ? { version: match[1], id: match[2] } : null;
  }).filter(Boolean);
  if (!candidates.length) throw new Error('iOS 26シミュレータruntimeが見つかりません。');
  candidates.sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }));
  return candidates[0];
}

function iosDeviceType(output) {
  const lines = text(output).split(/\r?\n/);
  for (const line of lines) {
    const match = line.match(/^\s*(iPhone[^()]{1,80})\s+\((com\.apple\.CoreSimulator\.SimDeviceType\.[A-Za-z0-9-]+)\)/);
    if (match) return { name: match[1].trim(), id: match[2] };
  }
  throw new Error('利用できるiPhoneシミュレータ機種が見つかりません。');
}

function uuid(output) {
  const match = text(output).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  if (!match) throw new Error('作成したiOSシミュレータのIDを読み取れません。');
  return match[0];
}

function requireAbsoluteChild(dir, name) {
  const path = resolve(dir, name);
  const rel = relative(resolve(dir), path);
  if (!rel || rel.startsWith('..') || rel.includes('/') || rel.includes('\\') || basename(path) !== name) {
    throw new Error('iOS adapterのパスが作業ディレクトリ外です。');
  }
  return path;
}

export function infoPlist() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key><string>ja</string>
  <key>CFBundleDisplayName</key><string>Eve Game</string>
  <key>CFBundleExecutable</key><string>EveGame</string>
  <key>CFBundleIdentifier</key><string>${BUNDLE_ID}</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundleName</key><string>Eve Game</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSRequiresIPhoneOS</key><true/>
  <key>UILaunchScreen</key><dict/>
  <key>MinimumOSVersion</key><string>26.0</string>
  <key>UIDeviceFamily</key><array><integer>1</integer><integer>2</integer></array>
</dict>
</plist>
`;
}

function sourceRuleChecks(source, genre) {
  const forbidden = [
    /\b(?:URLSession|URLRequest|URL\s*\(|Process\s*\(|FileHandle|FileManager|UserDefaults|SecItem|CFNetwork)\b/i,
    /\b(?:http|https|ftp):\/\//i,
    /BEGIN (?:RSA|OPENSSH|EC) PRIVATE KEY|Bearer\s+[A-Za-z0-9._-]{12,}|sk-[A-Za-z0-9]/i,
  ];
  for (const pattern of forbidden) {
    if (pattern.test(source)) throw new Error(`ios_source_policy_failed:${pattern}`);
  }
  const common = ['import SwiftUI', 'struct EveGameApp: App', 'struct GameView: View'];
  const byGenre = {
    action: ['private func actionTap', 'gameGoal'],
    puzzle: ['private func chooseCard', 'matched.allSatisfy'],
    adventure: ['private func chooseAdventure', 'adventureStep >= 3'],
    rhythm: ['private func stopRhythm', 'TimelineView'],
  };
  const handlers = isWorld(genre)
    ? ['private func chooseWorld', 'private func saveWorld', 'private func restoreWorld']
    : ['.onAppear { reset() }', 'private func clearGame()', ...byGenre[genre]];
  const missing = [...common, ...handlers].filter(fragment => !source.includes(fragment));
  if (missing.length) throw new Error(`ios_rule_source_check_failed:${missing.join(',')}`);
}

function operationDescription(genre) {
  if (isWorld(genre)) return '選択肢による進行、ゴール、やり直しとしおりからの再開を確認';
  const checks = {
    action: '星を目標回数タップしてクリア条件を確認',
    puzzle: '6枚のカードで3組をそろえる条件を確認',
    adventure: '3回の左右選択でクリア条件を確認',
    rhythm: '中央判定の成功回数と再開条件を確認',
  };
  return checks[genre];
}

function worldTestSource(source, genre, spec) {
  const mode = 'private let eveTestMode = CommandLine.arguments.contains("-eve-test")\n';
  const viewEnd = '.preferredColorScheme(.dark)';
  const anchor = '    private func chooseWorld';
  if (!source.includes(viewEnd) || !source.includes(anchor) || !source.includes('private let gameTitle =')) {
    throw new Error('ios_world_test_source_template_mismatch');
  }
  const steps = worldSteps(genre, spec).map(([button, index]) => `(${button}, ${index})`).join(', ');
  const test = `    private func runEveTest() {
        let steps = [${steps}]
        var verified = worldIndex == 0 && bookmark == nil
        for (index, step) in steps.enumerated() {
            chooseWorld(step.0)
            verified = verified && worldIndex == step.1 && !node.text.isEmpty && !node.art.isEmpty
            if index == 0 {
                saveWorld()
                verified = verified && bookmark == worldIndex
            }
        }
        verified = verified && node.win && node.actions == ["もう一度"]
        chooseWorld(0)
        verified = verified && worldIndex == 0
        restoreWorld()
        verified = verified && worldIndex == steps[0].1
        let result = verified ? "EVE_TEST_COMPLETE" : "EVE_TEST_FAILED"
        let document = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("${TEST_MARKER}")
        try? Data(result.utf8).write(to: document, options: .atomic)
    }

`;
  return source.replace('private let gameTitle =', mode + 'private let gameTitle =')
    .replace(viewEnd, viewEnd + '\n        .onAppear { if eveTestMode { runEveTest() } }')
    .replace(anchor, test + anchor);
}

function testSource(source) {
  const mode = 'private let eveTestMode = CommandLine.arguments.contains("-eve-test")\n';
  let generated = source.replace('private let gameTitle =', mode + 'private let gameTitle =');
  generated = generated.replace('.onAppear { reset() }', '.onAppear {\n            reset()\n            if eveTestMode { runEveTest() }\n        }');
  const anchor = '    private func clearGame() {';
  if (!generated.includes(mode.trim()) || !generated.includes(anchor)) throw new Error('ios_test_source_template_mismatch');
  const test = `    private func runEveTest() {
        var behaviorVerified = true
        switch genre {
        case .action:
            let size = CGSize(width: 320, height: 320)
            for _ in 0..<gameGoal { actionTap(in: size) }
        case .puzzle:
            var firstBySymbol: [String: Int] = [:]
            for index in cards.indices {
                if let first = firstBySymbol[cards[index]] {
                    chooseCard(first)
                    chooseCard(index)
                } else {
                    firstBySymbol[cards[index]] = index
                }
            }
        case .adventure:
            for route in 0..<8 {
                behaviorVerified = behaviorVerified && adventureCorrect == 0 && path.isEmpty
                for scene in 0..<3 {
                    let side = (route >> scene) & 1
                    chooseAdventure(side)
                    behaviorVerified = behaviorVerified && adventureStep == scene + 1 && path.last == adventureChoices[2 * scene + side]
                }
                let won = [0, 1, 2, 4].contains(route ^ Int(gameSeed % 8))
                behaviorVerified = behaviorVerified && cleared && status == (won ? gamePrize + "を見つけた！" : "雲の港に到着")
                if route < 7 { reset() }
            }
        case .rhythm:
            let entry = (gamePaceMilliseconds + 4) / 5
            let exit = 3 * gamePaceMilliseconds / 10
            for (elapsed, expected) in [(entry - 1, 0), (entry, 1), (exit, 1), (exit + 1, 0)] {
                reset()
                stopRhythm(at: rhythmStarted + elapsed)
                behaviorVerified = behaviorVerified && rhythmHits == expected
            }
            reset()
            behaviorVerified = behaviorVerified && rhythmLastHit == -1 && rhythmSample(at: rhythmStarted).position == 0
            let turn = rhythmSample(at: rhythmStarted + (gamePaceMilliseconds + 1) / 2).position
            let returned = rhythmSample(at: rhythmStarted + gamePaceMilliseconds).position
            behaviorVerified = behaviorVerified && turn >= gamePaceMilliseconds - 1 && returned == 0
            for index in 0..<gameGoal {
                let tick = rhythmStarted + (2 * index + 1) * gamePaceMilliseconds / 4
                stopRhythm(at: tick)
                behaviorVerified = behaviorVerified && rhythmHits == index + 1
                if !cleared {
                    stopRhythm(at: tick + 1)
                    behaviorVerified = behaviorVerified && rhythmHits == index + 1
                }
            }
        }
        let clearedByRule = cleared
        reset()
        let resetByRule = !cleared && taps == 0 && adventureStep == 0 && adventureCorrect == 0 && path.isEmpty && status.isEmpty && rhythmHits == 0 && rhythmLastHit == -1 && stoppedMarker == 0
        let result = behaviorVerified && clearedByRule && resetByRule ? "EVE_TEST_COMPLETE" : "EVE_TEST_FAILED"
        let document = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("${TEST_MARKER}")
        try? Data(result.utf8).write(to: document, options: .atomic)
    }

`;
  return generated.replace(anchor, test + anchor);
}

async function runCommand(ctx, program, args, options = {}) {
  return ctx.run(program, args, { cwd: ctx.dir, timeout: COMMAND_TIMEOUT, ...options });
}

// bootstatus -b starts this job's simulator if needed. A cold boot can spend
// most of the combined six-minute budget before the device reports booting.
export async function installOnFreshSimulator(ctx, device, stagedApp) {
  await runCommand(ctx, '/usr/bin/xcrun', ['simctl', 'bootstatus', device, '-b'], { timeout: 360_000 });
  await runCommand(ctx, '/usr/bin/xcrun', ['simctl', 'install', device, stagedApp], { timeout: 240_000 });
}

// Only the throwaway simulator created for this build can be restarted here.
// Keep the same seven-minute budget. Never retry an explicit failure or cancellation.
export async function launchSimulatorApp(ctx, device, test = false) {
  const args = ['simctl', 'launch', '--terminate-running-process', device, BUNDLE_ID];
  if (test) args.push('-eve-test');
  const launch = async timeout => commandOutput(await runCommand(ctx, '/usr/bin/xcrun', args, { timeout }));
  try {
    return await launch(300_000);
  } catch (error) {
    if (error?.code === 'ABORT_ERR' || error?.name === 'AbortError' || !error?.killed || error?.signal !== 'SIGTERM') throw error;
    return launch(120_000);
  }
}

async function cleanupSimulator(ctx, device) {
  if (!device) return;
  try { await runCommand(ctx, '/usr/bin/xcrun', ['simctl', 'shutdown', device], { timeout: 30_000, cleanup: true }); } catch { /* best effort */ }
  try { await runCommand(ctx, '/usr/bin/xcrun', ['simctl', 'delete', device], { timeout: 30_000, cleanup: true }); } catch { /* best effort */ }
}

async function readTestMarker(ctx, device) {
  let container;
  try {
    container = text(commandOutput(await runCommand(ctx, '/usr/bin/xcrun', ['simctl', 'get_app_container', device, BUNDLE_ID, 'data'], { timeout: 60_000 })))
      .split(/\r?\n/).map(line => line.trim()).find(line => line.startsWith('/'));
  } catch {
    throw new Error('iOS自己テストの保存先を取得できません。');
  }
  if (!container || !isAbsolute(container)) throw new Error('iOS自己テストの保存先が不正です。');
  const marker = join(container, 'Documents', TEST_MARKER);
  for (let attempt = 0; attempt < 160; attempt++) {
    try {
      if ((await readFile(marker, 'utf8')).trim() === 'EVE_TEST_COMPLETE') return true;
    } catch { /* SwiftUIの初回起動を待つ */ }
    await new Promise(resolveDelay => setTimeout(resolveDelay, 250));
  }
  throw new Error('iOS自己テストが完了マーカーを書きませんでした。');
}

export async function ios(ctx) {
  assertContext(ctx);
  const sourcePath = requireAbsoluteChild(ctx.dir, SOURCE_NAME);
  const buildRoot = join(ctx.dir, BUILD_DIR);
  const testBuildRoot = join(ctx.dir, TEST_BUILD_DIR);
  const appPath = join(buildRoot, 'EveGame.app');
  const testAppPath = join(testBuildRoot, 'EveGame.app');
  const testSourcePath = join(testBuildRoot, SOURCE_NAME);
  const executablePath = join(appPath, 'EveGame');
  const testExecutablePath = join(testAppPath, 'EveGame');
  const screenshotPath = requireAbsoluteChild(ctx.dir, SCREENSHOT_NAME);
  const normalScreenshotPath = requireAbsoluteChild(ctx.dir, NORMAL_SCREENSHOT_NAME);
  let device;
  let installRoot;

  const source = await readFile(sourcePath, 'utf8').catch(error => {
    throw new Error(`EveGameApp.swiftを読めません: ${errorText(error)}`);
  });
  if (source.length > 128 * 1024) stop(ctx, 'iOSスターターのソースが大きすぎます。');
  sourceRuleChecks(source, ctx.genre);

  let sdk;
  let sdkVersion;
  let runtime;
  let deviceType;
  try {
    sdk = text(commandOutput(await runCommand(ctx, '/usr/bin/xcrun', ['--sdk', 'iphonesimulator', '--show-sdk-path']))).trim();
    sdkVersion = text(commandOutput(await runCommand(ctx, '/usr/bin/xcrun', ['--sdk', 'iphonesimulator', '--show-sdk-version']))).trim();
    runtime = iosRuntime(commandOutput(await runCommand(ctx, '/usr/bin/xcrun', ['simctl', 'list', 'runtimes', 'available'])));
    const availableTypes = commandOutput(await runCommand(ctx, '/usr/bin/xcrun', ['simctl', 'list', 'devicetypes', 'available']));
    try {
      deviceType = iosDeviceType(availableTypes);
    } catch {
      // Some Xcode releases return an empty "available" list while installed
      // device types are still usable with the selected runtime.
      deviceType = iosDeviceType(commandOutput(await runCommand(ctx, '/usr/bin/xcrun', ['simctl', 'list', 'devicetypes'])));
    }
  } catch {
    stop(ctx, 'iOSシミュレータを利用できません。MacでXcodeとiOSランタイムを確認してください。');
  }
  if (!sdk.startsWith('/') || !sdkVersion || !runtime?.id || !deviceType?.id) {
    stop(ctx, 'iOSシミュレータのSDKまたはruntimeが不正です。');
  }
  const architecture = ARCHITECTURES.has(process.arch) ? process.arch : 'arm64';
  const target = `${architecture}-apple-ios${sdkVersion}-simulator`;

  await rm(buildRoot, { recursive: true, force: true });
  await mkdir(appPath, { recursive: true });
  await writeFile(join(appPath, 'Info.plist'), infoPlist(), 'utf8');
  try {
    await runCommand(ctx, '/usr/bin/xcrun', [
      '--sdk', 'iphonesimulator', 'swiftc',
      '-parse-as-library', '-module-name', 'EveGame',
      '-target', target, '-sdk', sdk,
      '-framework', 'SwiftUI', '-framework', 'Foundation',
      sourcePath, '-o', executablePath,
    ], { timeout: 180_000 });
  } catch (error) {
    throw new Error(`iOS Swiftスターターのビルドに失敗しました: ${errorText(error)}`);
  }
  await writeFile(join(appPath, 'Info.plist'), infoPlist(), 'utf8');

  await rm(testBuildRoot, { recursive: true, force: true });
  await mkdir(testAppPath, { recursive: true });
  const withTest = isWorld(ctx.genre) ? worldTestSource(source, ctx.genre, ctx.spec) : testSource(source);
  await writeFile(testSourcePath, withTest, 'utf8');
  await writeFile(join(testAppPath, 'Info.plist'), infoPlist(), 'utf8');
  try {
    await runCommand(ctx, '/usr/bin/xcrun', [
      '--sdk', 'iphonesimulator', 'swiftc',
      '-parse-as-library', '-module-name', 'EveGame',
      '-target', target, '-sdk', sdk,
      '-framework', 'SwiftUI', '-framework', 'Foundation',
      testSourcePath, '-o', testExecutablePath,
    ], { timeout: 180_000 });
  } catch (error) {
    throw new Error(`iOS自己テスト版のSwiftビルドに失敗しました: ${errorText(error)}`);
  }
  await writeFile(join(testAppPath, 'Info.plist'), infoPlist(), 'utf8');

  try {
    ctx.progress('test');
    // CoreSimulator's install service may not be able to read protected Documents paths.
    installRoot = await mkdtemp(join(tmpdir(), 'eve-ios-install-'));
    const stagedApp = join(installRoot, 'normal', 'EveGame.app');
    const stagedTestApp = join(installRoot, 'test', 'EveGame.app');
    await mkdir(join(installRoot, 'normal'));
    await mkdir(join(installRoot, 'test'));
    await cp(appPath, stagedApp, { recursive: true });
    await cp(testAppPath, stagedTestApp, { recursive: true });
    const name = `EveGame-iOS-${process.pid}-${Date.now()}`;
    device = uuid(commandOutput(await runCommand(ctx, '/usr/bin/xcrun', ['simctl', 'create', name, deviceType.id, runtime.id], { timeout: 60_000 })));
    await installOnFreshSimulator(ctx, device, stagedApp);
    const normalLaunch = await launchSimulatorApp(ctx, device);
    if (!normalLaunch || /failed|error/i.test(normalLaunch)) throw new Error(`通常版simctl launchの応答が不正です: ${normalLaunch.slice(0, 500)}`);
    await new Promise(resolveDelay => setTimeout(resolveDelay, 1800));
    await runCommand(ctx, '/usr/bin/xcrun', ['simctl', 'io', device, 'screenshot', normalScreenshotPath], { timeout: 120_000 });
    const normalScreenshot = await readFile(normalScreenshotPath);
    if (normalScreenshot.length < 128 || normalScreenshot[0] !== 0x89 || normalScreenshot[1] !== 0x50 || normalScreenshot[2] !== 0x4e || normalScreenshot[3] !== 0x47) {
      throw new Error('通常版のiOS起動画面をPNGで取得できません。');
    }
    try { await runCommand(ctx, '/usr/bin/xcrun', ['simctl', 'terminate', device, BUNDLE_ID], { timeout: 30_000 }); } catch { /* test版を同じbundle idで起動する */ }
    await runCommand(ctx, '/usr/bin/xcrun', ['simctl', 'install', device, stagedTestApp], { timeout: 240_000 });
    const launch = await launchSimulatorApp(ctx, device, true);
    if (!launch || /failed|error/i.test(launch)) throw new Error(`simctl launchの応答が不正です: ${launch.slice(0, 500)}`);
    await readTestMarker(ctx, device);
    await new Promise(resolveDelay => setTimeout(resolveDelay, 900));
    await runCommand(ctx, '/usr/bin/xcrun', ['simctl', 'io', device, 'screenshot', screenshotPath], { timeout: 60_000 });
    const screenshot = await readFile(screenshotPath);
    if (screenshot.length < 128 || screenshot[0] !== 0x89 || screenshot[1] !== 0x50 || screenshot[2] !== 0x4e || screenshot[3] !== 0x47) {
      throw new Error('起動後のiOS画面をPNGで取得できません。');
    }
    return {
      artifact: relative(ctx.dir, appPath),
      level: 'simulator',
      detail: `iOS ${runtime.version} のシミュレータで通常版を起動。自己テスト版で${operationDescription(ctx.genre)}${isWorld(ctx.genre) ? 'しました' : 'し、再開を検査しました'}。実機・配布署名は未確認です。`,
    };
  } catch (error) {
    throw new Error(`iOSシミュレータ検証に失敗しました: ${errorText(error)}`);
  } finally {
    await cleanupSimulator(ctx, device);
    if (installRoot) await rm(installRoot, { recursive: true, force: true }).catch(() => {});
    await rm(screenshotPath, { force: true }).catch(() => {});
    await rm(normalScreenshotPath, { force: true }).catch(() => {});
    await rm(testBuildRoot, { recursive: true, force: true }).catch(() => {});
  }
}
