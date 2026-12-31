import { access, constants, readFile, stat, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { isWorld } from '../../lib/eve-game-world.ts';
import { worldSteps } from './world-check.mjs';

const GENRES = new Set(['action', 'puzzle', 'adventure', 'rhythm']);
const TEXT = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}A-Za-z0-9ー ]{1,24}$/u;
const PRESET = `[preset.0]

name="Eve PCK"
platform="Linux/X11"
runnable=false
dedicated_server=false
custom_features=""
export_filter="all_resources"
include_filter=""
exclude_filter=""
export_path=""
patches=PackedStringArray()
encryption_include_filters=""
encryption_exclude_filters=""
encrypt_pck=false
encrypt_directory=false

[preset.0.options]
custom_template/debug=""
custom_template/release=""
binary_format/embed_pck=false
`;

// This harness only drives the fixed Godot starter API. It never evaluates or
// executes text from the game definition, and it deliberately does not use a
// network, plugin, Steamworks SDK, or publishing credential.
const HEADLESS_TEST = `extends SceneTree

var game: Node
var tick := 2000

func _init() -> void:
    call_deferred("run_test")

func check(condition: bool, label: String) -> bool:
    if not condition:
        push_error("EVE_GODOT_FAIL " + label)
        quit(1)
        return false
    return true

func tap(point: Vector2) -> void:
    var event := InputEventMouseButton.new()
    event.button_index = MOUSE_BUTTON_LEFT
    event.pressed = true
    event.position = point
    game._unhandled_input(event)

func card_point(index: int) -> Vector2:
    return Vector2(120.0 + float(index % 3) * 190.0 + 20.0, 130.0 + float(index / 3) * 120.0 + 20.0)

func clock() -> int:
    return tick

func check_adventure() -> bool:
    for path in range(8):
        if not check(game.adventure_path.is_empty() and game.adventure_correct == 0 and game.adventure_ending.is_empty(), "adventure_reset"):
            return false
        for index in range(3):
            var side := (path >> index) & 1
            tap(Vector2(100.0 + side * 440.0, 300.0))
            if not check(game.adventure_step == index + 1, "adventure_step"):
                return false
            if not check(game.adventure_path[index] == game.ADVENTURE_CHOICES[index * 2 + side], "adventure_choice"):
                return false
        var expected: String = game.PRIZE + "を見つけた！" if ((path ^ game.STAGE_SEED) & 7) in [0, 1, 2, 4] else "雲の港に到着"
        if not check(game.cleared and game.adventure_ending == expected, "adventure_ending"):
            return false
        if path < 7:
            tap(Vector2(10.0, 10.0))
    return true

func check_rhythm() -> bool:
    var pace: int = game.PACE_MS
    var entry := ceili(pace / 5.0)
    var exit := floori(3.0 * pace / 10.0)
    var point := Vector2(480.0, 252.0)
    var probes := [[entry - 1, 0], [entry, 1], [exit, 1], [exit + 1, 0]]
    for probe in probes:
        game.reset_game()
        tick += int(probe[0])
        tap(point)
        if not check(game.rhythm_hits == probe[1], "rhythm_boundary"):
            return false
    var start := tick
    game.reset_game()
    if not check(game.rhythm_last_hit == -1 and game.rhythm_sample() == Vector2i.ZERO, "rhythm_reset"):
        return false
    tick = start + ceili(pace / 2.0)
    if not check(game.rhythm_sample().y >= pace - 1, "rhythm_turn"):
        return false
    tick = start + pace
    if not check(game.rhythm_sample().y == 0, "rhythm_round_trip"):
        return false
    game.reset_game()
    start = tick
    for index in range(game.GOAL):
        tick = start + floori((2 * index + 1) * pace / 4.0)
        tap(point)
        if not check(game.rhythm_hits == index + 1, "rhythm_hit"):
            return false
        if not game.cleared:
            tick += 1
            tap(point)
            if not check(game.rhythm_hits == index + 1, "rhythm_duplicate"):
                return false
    return true

func run_test() -> void:
    game = load("res://Main.tscn").instantiate()
    root.add_child(game)
    await process_frame
    game.rhythm_clock = clock
    game.reset_game()
    var genre: String = game.GENRE
    if genre == "action":
        for index in range(game.GOAL):
            tap(game.star)
            if not check(game.taps == index + 1, "action_score"):
                return
    elif genre == "puzzle":
        var seen: Dictionary = {}
        for index in range(game.cards.size()):
            var symbol: String = game.cards[index]
            if seen.has(symbol):
                tap(card_point(int(seen[symbol])))
                tap(card_point(index))
                seen.erase(symbol)
            else:
                seen[symbol] = index
    elif genre == "adventure":
        if not check_adventure():
            return
    elif genre == "rhythm":
        if not check_rhythm():
            return
    else:
        push_error("EVE_GODOT_FAIL genre")
        quit(1)
        return
    if not check(game.cleared, "clear"):
        return
    tap(Vector2(10.0, 10.0))
    if not check(not game.cleared, "replay_clear"):
        return
    print("EVE_GODOT_PASS " + genre)
    quit(0)
`;

async function executable(path) {
  try {
    await access(path, constants.X_OK);
    return path;
  } catch {
    return null;
  }
}

async function godotProgram() {
  const candidates = [];
  const explicit = process.env.EVE_GODOT;
  if (explicit && isAbsolute(explicit)) candidates.push(explicit);
  candidates.push('/Applications/Godot.app/Contents/MacOS/Godot');
  const pathEntries = String(process.env.PATH || '').split(process.platform === 'win32' ? ';' : ':');
  for (const command of ['godot4', 'godot']) {
    for (const entry of pathEntries) {
      if (entry) candidates.push(join(entry, command));
    }
  }
  for (const candidate of new Set(candidates)) {
    const found = await executable(candidate);
    if (found) return found;
  }
  return 'godot4';
}

function validText(value) {
  return typeof value === 'string' && value.trim() === value && TEXT.test(value);
}

function validateSpec(spec, genre) {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec) || (!GENRES.has(genre) && !isWorld(genre))) {
    throw new Error('Steam用ゲーム定義を確認できません。');
  }
  const { title, hero, prize, goal, pace, seed, choices } = spec;
  if (![title, hero, prize].every(validText) || !Number.isInteger(goal) || goal < 3 || goal > 9 ||
    !Number.isInteger(pace) || pace < 900 || pace > 2400 || !Number.isInteger(seed) || seed < 1 || seed > 9999 ||
    !Array.isArray(choices) || choices.length !== 6 || !choices.every(validText)) {
    throw new Error('Steam用ゲーム定義を確認できません。');
  }
}

async function requiredFile(dir, name) {
  const path = join(dir, name);
  try {
    if (!(await stat(path)).isFile()) throw new Error('not file');
    return path;
  } catch {
    throw new Error(`Godotの${name}が作業ディレクトリ直下にありません。`);
  }
}

async function fixedPreset(dir) {
  const path = join(dir, 'export_presets.cfg');
  try {
    const current = await readFile(path, 'utf8');
    if (!current.includes('name="Eve PCK"') || !current.includes('platform="Linux/X11"')) {
      throw new Error('Steam用の固定PCKプリセット以外は使用できません。');
    }
  } catch (error) {
    if (error?.message?.startsWith('Steam用')) throw error;
    await writeFile(path, PRESET, { encoding: 'utf8', flag: 'wx' });
  }
  return path;
}

function worldHarness(genre, spec) {
  return `extends SceneTree

const STEPS := ${JSON.stringify(worldSteps(genre, spec))}

func _init() -> void:
    call_deferred("run_test")

func check(condition: bool, label: String) -> bool:
    if not condition:
        push_error("EVE_GODOT_FAIL " + label)
        quit(1)
    return condition

func run_test() -> void:
    var game: Node = load("res://Main.tscn").instantiate()
    root.add_child(game)
    await process_frame
    if not check(game.world_index == 0 and game.restore_button.disabled, "world_start"):
        return
    for i in range(STEPS.size()):
        var step: Array = STEPS[i]
        var button: Button = game.world_buttons[step[0]]
        if not check(button.visible and not button.text.is_empty(), "world_control"):
            return
        button.pressed.emit()
        if not check(game.world_index == step[1] and not game.heading.text.is_empty() and not game.art_label.text.is_empty(), "world_transition"):
            return
        if i == 0:
            game.save_button.pressed.emit()
            if not check(not game.restore_button.disabled, "world_bookmark"):
                return
    if not check(game.NODES[game.world_index]["win"] and game.world_buttons[0].text == "もう一度" and not game.save_button.visible, "world_win"):
        return
    game.world_buttons[0].pressed.emit()
    if not check(game.world_index == 0, "world_replay"):
        return
    game.restore_button.pressed.emit()
    if not check(game.world_index == STEPS[0][1], "world_resume"):
        return
    print("EVE_GODOT_PASS ${genre}")
    quit(0)
`;
}

async function fixedHarness(dir, genre, spec) {
  const path = join(dir, 'eve-headless-test.gd');
  await writeFile(path, isWorld(genre) ? worldHarness(genre, spec) : HEADLESS_TEST, { encoding: 'utf8' });
  return path;
}

function detail(genre) {
  if (isWorld(genre)) return 'Godot 4 headlessでPCKを起動し、操作、クリア、やり直し、しおりからの再開を確認しました。';
  const names = { action: 'アクション', puzzle: 'パズル', adventure: 'アドベンチャー', rhythm: 'リズム' };
  return `Godot 4 headlessで${names[genre]}のPCK自体を--main-packで起動・操作し、クリアと再開を確認しました。Steamworks、署名、ストア公開は未実施です。`;
}

async function runGodot(run, program, args, options, label) {
  try {
    return await run(program, args, options);
  } catch (error) {
    const stderr = [label, error?.stderr, error?.stdout].filter(value => typeof value === 'string' && value).join('\n');
    throw Object.assign(error instanceof Error ? error : new Error(label), {
      message: `${label}: ${error?.message || 'Godot command failed'}`,
      stderr,
      stdout: error?.stdout,
    });
  }
}

export async function steam(ctx) {
  const { dir, spec, genre, run, blocked, progress } = ctx ?? {};
  if (typeof dir !== 'string' || !isAbsolute(dir) || typeof run !== 'function' || typeof blocked !== 'function' ||
    typeof progress !== 'function') throw new Error('Steamビルドの実行契約を確認できません。');
  validateSpec(spec, genre);
  await requiredFile(dir, 'project.godot');
  await requiredFile(dir, 'Main.tscn');
  const main = await requiredFile(dir, 'main.gd');
  const source = await readFile(main, 'utf8');
  const handlers = isWorld(genre) ? ['func choose_world', 'func restore_world'] : ['func _unhandled_input', 'func reset_game'];
  if (!source.includes('extends Node2D') || handlers.some(handler => !source.includes(handler))) {
    throw new Error('固定のGodotゲーム雛形を確認できません。');
  }
  const godot = await godotProgram();
  await fixedPreset(dir);
  const harness = await fixedHarness(dir, genre, spec);
  const common = { cwd: dir, timeout: 180_000 };
  try {
    await runGodot(run, godot, ['--headless', '--path', dir, '--editor', '--quit'], common, 'Godotのプロジェクト検証に失敗しました');
  } catch (error) {
    if (error?.code === 'ENOENT') blocked('Godot 4 headlessが見つかりません。公式Godot 4を用意してください。');
    throw error;
  }
  const artifact = 'EveGame.pck';
  const output = join(dir, artifact);
  await runGodot(run, godot, ['--headless', '--path', dir, '--export-pack', 'Eve PCK', output], common, 'GodotのPCK書き出しに失敗しました');
  progress('test');
  const test = await runGodot(run, godot, ['--headless', '--main-pack', output, '--script', harness], common, 'GodotのPCK操作テストに失敗しました');
  const text = [test?.stdout, test?.stderr].filter(value => typeof value === 'string').join('\n');
  if (/EVE_GODOT_FAIL|SCRIPT ERROR/i.test(text) || !text.includes(`EVE_GODOT_PASS ${genre}`)) {
    throw Object.assign(new Error('Godotのクリア・再開テスト結果を確認できません。'), { stderr: text, stdout: test?.stdout });
  }
  const pck = await readFile(output);
  if (pck.length < 32 || pck.subarray(0, 4).toString('ascii') !== 'GDPC') throw new Error('Godot PCKの内容を確認できません。');
  return { artifact, detail: detail(genre), level: 'runtime' };
}
