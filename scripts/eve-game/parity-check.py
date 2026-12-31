#!/usr/bin/env python3
"""Independent Web/Luau parity checks for generated Eve games.

The generated Web and Luau files are treated as black boxes.  With no input
paths this script generates fresh artifacts from the current TypeScript
generators into --out, outside the repository, and then drives those artifacts.
The adventure oracle uses only seed bits, the fixed questions, and the fixed
treasure/port rule; it does not import game implementation logic.
"""

from __future__ import annotations

import argparse
import csv
import json
import subprocess
import sys
from pathlib import Path
from typing import Any

from playwright.sync_api import sync_playwright


QUESTIONS = ["最初にどうする？", "次の一手は？", "最後はどうする？"]
PORT_END = "雲の港に到着"
PRIZE = "銀塵粉"
TREASURE_END = PRIZE + "を見つけた！"
SEEDS = [953, *range(1, 100)]
RHYTHM_PACE = 2000

DEFAULT_SPEC = {
    "title": "星海探険",
    "hero": "カオル",
    "prize": PRIZE,
    "palette": 2,
    "goal": 6,
    "pace": RHYTHM_PACE,
    "seed": 953,
    "choices": ["森に入る", "川を渡る", "風に乗る", "道を歩く", "星を拾う", "塔に登る"],
    "test": "restart",
    "models": [],
}


class CheckFailure(RuntimeError):
    pass


class Logger:
    def __init__(self, path: Path):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("", encoding="utf-8")
        self.path = path

    def write(self, message: str) -> None:
        print(message)
        with self.path.open("a", encoding="utf-8") as stream:
            stream.write(message + "\n")


def fail(message: str) -> None:
    raise CheckFailure(message)


def expect(condition: bool, message: str) -> None:
    if not condition:
        fail(message)


def route_label(route: int) -> str:
    return "".join("右" if (route >> step) & 1 else "左" for step in range(3))


def expected_scores(seed: int, route: int) -> list[int]:
    score = 0
    result: list[int] = []
    for step in range(3):
        side = (route >> step) & 1
        if side == ((seed >> step) & 1):
            score += 1
        result.append(score)
    return result


def expected_result(scores: list[int]) -> str:
    return TREASURE_END if scores[-1] >= 2 else PORT_END


def parse_args() -> argparse.Namespace:
    repo = Path(__file__).resolve().parents[2]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, default=repo)
    parser.add_argument("--out", type=Path, default=repo.parent / "r1-proof")
    parser.add_argument("--web", action="append", type=Path, help="generated Web HTML; repeatable")
    parser.add_argument("--luau", action="append", type=Path, help="generated Luau source; repeatable")
    parser.add_argument("--luau-cli", type=Path, default=repo.parent / "luau-tools" / "bin" / "luau")
    parser.add_argument("--skip-generate", action="store_true", help="require generated inputs")
    parser.add_argument("--skip-mutant", action="store_true", help="skip deliberate broken-copy checks")
    parser.add_argument("--rhythm-only", action="store_true", help="run only the rhythm and mutant checks against existing/generated artifacts")
    return parser.parse_args()


def node_generate(repo: Path, out: Path, spec: dict[str, Any], logger: Logger):
    generated = out / "generated"
    generated.mkdir(parents=True, exist_ok=True)
    js = r"""
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const [repo, out, specText] = process.argv.slice(1);
const root = resolve(repo);
const destination = resolve(out);
const spec = JSON.parse(specText);
const { previewGame } = await import(pathToFileURL(join(root, 'lib/eve-game-preview.ts')).href);
const { gameStarter } = await import(pathToFileURL(join(root, 'lib/eve-game-starters.ts')).href);
mkdirSync(destination, { recursive: true });
const seeds = [953, ...Array.from({ length: 99 }, (_, i) => i + 1)];
for (const seed of seeds) {
  const current = { ...spec, seed, pace: 2000 };
  writeFileSync(join(destination, `web-${seed}.html`), previewGame('adventure', current));
  writeFileSync(join(destination, `luau-${seed}.lua`), gameStarter('roblox', 'adventure', current)['EveGame.client.lua']);
}
const rhythm = { ...spec, seed: 953, pace: 2000 };
writeFileSync(join(destination, 'web-rhythm-953.html'), previewGame('rhythm', rhythm));
writeFileSync(join(destination, 'luau-rhythm-953.lua'), gameStarter('roblox', 'rhythm', rhythm)['EveGame.client.lua']);
console.log(JSON.stringify({ seeds: seeds.length, destination }));
"""
    command = ["node", "--experimental-strip-types", "--input-type=module", "-e", js, "--", str(repo), str(generated), json.dumps(spec, ensure_ascii=False)]
    logger.write("COMMAND node --experimental-strip-types --input-type=module -e <generator>")
    process = subprocess.run(command, cwd=repo, capture_output=True, text=True)
    (out / "node-generate.stdout.log").write_text(process.stdout, encoding="utf-8")
    (out / "node-generate.stderr.log").write_text(process.stderr, encoding="utf-8")
    expect(process.returncode == 0, "生成器失敗: " + process.stderr[-2000:])
    web = {seed: generated / f"web-{seed}.html" for seed in SEEDS}
    luau = {seed: generated / f"luau-{seed}.lua" for seed in SEEDS}
    return web, luau, generated / "web-rhythm-953.html", generated / "luau-rhythm-953.lua"


def resolve_artifacts(paths: list[Path] | None, pattern: str, seeds: list[int]) -> dict[int, Path]:
    if not paths:
        return {}
    found: list[Path] = []
    for path in paths:
        path = path.resolve()
        found.extend(sorted(path.glob(pattern)) if path.is_dir() else [path])
    result: dict[int, Path] = {}
    for path in found:
        for seed in seeds:
            if path.stem.endswith(f"-{seed}") or path.stem.endswith(f"_{seed}"):
                result[seed] = path
                break
    expect(len(result) == len(seeds), f"{pattern} は{len(seeds)}件必要ですが{len(result)}件です")
    return result


def state(page: Any) -> dict[str, Any]:
    return page.evaluate(
        "() => ({n, keys: area.dataset.keys ?? null, question: area.querySelector('p')?.textContent ?? null, "
        "buttons: area.querySelectorAll('button').length, result: area.querySelector('b')?.textContent ?? null, won})"
    )


def launch_browser(playwright: Any) -> Any:
    system_chrome = Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    candidate = system_chrome if system_chrome.exists() else Path(playwright.chromium.executable_path)
    if not candidate.exists():
        cache = Path.home() / "Library" / "Caches" / "ms-playwright"
        matches = sorted(cache.glob("chromium-*/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"))
        expect(bool(matches), "Playwright用Chromeが見つかりません")
        candidate = matches[-1]
    return playwright.chromium.launch(headless=True, executable_path=str(candidate), args=["--disable-background-networking", "--no-sandbox"])


def run_web_adventure_batch(paths: dict[int, Path]) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    drive = """({seed}) => {
      const out = [];
      const snapshot = () => ({
        n, keys: area.dataset.keys ?? null,
        question: area.querySelector('p')?.textContent ?? null,
        buttons: area.querySelectorAll('button').length,
        result: area.querySelector('b')?.textContent ?? null,
        won
      });
      for (let route = 0; route < 8; route++) {
        const questions = [], scores = [];
        const initial = snapshot();
        if (initial.n !== 0 || initial.keys !== '0' || initial.buttons !== 2) throw Error('initial');
        for (let step = 0; step < 3; step++) {
          const before = snapshot();
          if (before.buttons !== 2) throw Error('buttons');
          questions.push(before.question);
          area.querySelectorAll('button')[(route >> step) & 1].click();
          const after = snapshot();
          scores.push(Number(after.keys));
          if (after.n !== step + 1) throw Error('n');
        }
        const result = snapshot();
        if (!result.result || result.buttons !== 1) throw Error('result');
        area.querySelector('button').click();
        const restarted = snapshot();
        if (restarted.n !== 0 || restarted.keys !== '0' || restarted.question !== '最初にどうする？') throw Error('restart');
        out.push({
          route,
          questions,
          scores,
          result: result.result,
          restart: 'pass'
        });
      }
      return out;
    }"""
    with sync_playwright() as playwright:
        browser = launch_browser(playwright)
        context = browser.new_context()
        context.route("**/*", lambda request: request.abort())
        try:
            for seed in SEEDS:
                page = context.new_page()
                try:
                    page.set_content(paths[seed].read_text(encoding="utf-8"), wait_until="domcontentloaded")
                    observed = page.evaluate(drive, seed)
                except Exception as error:
                    fail(f"Web seed={seed}: 8経路一括操作失敗: {error}")
                finally:
                    page.close()
                expect(len(observed) == 8, f"Web seed={seed}: 8経路出力")
                for item in observed:
                    route = int(item["route"])
                    scores = [int(value) for value in item["scores"]]
                    expect(item["questions"] == QUESTIONS, f"Web seed={seed}/{route}: 問い")
                    expect(scores == expected_scores(seed, route), f"Web seed={seed}/{route}: 得点")
                    expect(item["result"] == expected_result(scores), f"Web seed={seed}/{route}: 結末")
                    expect(item["restart"] == "pass", f"Web seed={seed}/{route}: 再開")
                    rows.append({"seed": seed, "route": route_label(route), "questions": "|".join(item["questions"]), "scores": ",".join(map(str, scores)), "result": item["result"], "restart": item["restart"]})
        finally:
            context.close()
            browser.close()
    return rows


def run_web_rhythm(path: Path) -> dict[str, Any]:
    checks = [("lower-1ms", 399, 0), ("lower", 400, 1), ("lower+1ms", 401, 1), ("0.41", 410, 1), ("upper-1ms", 599, 1), ("upper", 600, 1), ("upper+1ms", 601, 0)]
    with sync_playwright() as playwright:
        browser = launch_browser(playwright)
        context = browser.new_context()
        context.route("**/*", lambda request: request.abort())
        page = context.new_page()
        try:
            page.set_content(path.read_text(encoding="utf-8"), wait_until="domcontentloaded")
            observed = []
            for label, time_ms, expected in checks:
                value = page.evaluate("([t]) => { start(); simulate(t); area.querySelector('.hit').click(); return n; }", [time_ms])
                expect(value == expected, f"Web rhythm {label}: {value}!={expected}")
                observed.append({"label": label, "time_ms": time_ms, "hits": value})
            duplicate = page.evaluate("() => { start(); simulate(400); area.querySelector('.hit').click(); const first=n; area.querySelector('.hit').click(); const duplicate=n; simulate(1400); area.querySelector('.hit').click(); return {first,duplicate,next:n}; }")
            expect(duplicate == {"first": 1, "duplicate": 1, "next": 2}, f"Web rhythm duplicate/next: {duplicate}")
            return {"checks": observed, "duplicate": duplicate}
        finally:
            context.close()
            browser.close()


LUA_STUB = r'''local function event()
    return {Connect=function(self, fn) self.fire=fn end, fire=function() end}
end
local function empty() return {} end
local function instance()
    local object={Visible=true, Text="", Activated=event()}
    function object:Destroy() self.Destroyed=true end
    return object
end
local Instance={new=instance}
local UDim2={new=empty,fromScale=empty,fromOffset=empty}
local Vector2={new=empty}
local Color3={fromRGB=empty}
local Enum={Font={GothamBold={},Gotham={}}}
local Random={new=function(seed)
    return {NextInteger=function(_,a,_) return a end, NextNumber=function(_,a,_) return a end}
end}
local playerGuiStub={}
function playerGuiStub:FindFirstChild(_) return nil end
local player={WaitForChild=function(_,_) return playerGuiStub end}
local services={Players={LocalPlayer=player},RunService={RenderStepped=event()}}
local game={GetService=function(_,name) return services[name] end}
'''


def adventure_luau_test(seed: int) -> str:
    return f'''\nlocal TEST_SEED={seed}\nlocal EXPECTED_QUESTIONS={{"最初にどうする？","次の一手は？","最後はどうする？"}}\nlocal EXPECTED_PRIZE="{PRIZE}"\nfor route=0,7 do\n    assert(not cleared and adventureStep==0 and not replay.Visible)\n    assert(status.Text==EXPECTED_QUESTIONS[1])\n    local scores={{}}\n    local expected=0\n    for step=0,2 do\n        local side=math.floor(route/(2^step))%2\n        assert(status.Text:sub(1,#EXPECTED_QUESTIONS[step+1])==EXPECTED_QUESTIONS[step+1])\n        assert(choiceButtons[side+1].Visible)\n        choiceButtons[side+1].Activated.fire()\n        if side==math.floor(TEST_SEED/(2^step))%2 then expected+=1 end\n        assert(adventureStep==step+1)\n        assert(adventureCorrect==expected)\n        assert(#path==step+1)\n        table.insert(scores,tostring(expected))\n    end\n    local result=status.Text\n    local expectedResult=if expected>=2 then EXPECTED_PRIZE.."を見つけた！" else "雲の港に到着"\n    assert(cleared and replay.Visible and result==expectedResult)\n    print("ADVENTURE",TEST_SEED,route,table.concat(scores,","),result,"restart")\n    replay.Activated.fire()\n    assert(not cleared and adventureStep==0 and adventureCorrect==0 and #path==0 and not replay.Visible)\n    assert(status.Text==EXPECTED_QUESTIONS[1])\nend\n'''


def rhythm_luau_test() -> str:
    return '''
assert(PACE_MS==2000)
local function at(timeMs)
    __clock_ms=timeMs
    stopButton.Activated.fire()
    return rhythmHits
end
local checks={
    {"lower-1ms",399,0},{"lower",400,1},{"lower+1ms",401,1},
    {"0.41",410,1},{"upper-1ms",599,1},{"upper",600,1},{"upper+1ms",601,0},
}
for _,item in ipairs(checks) do
    __clock_ms=0
    reset()
    local hits=at(item[2])
    assert(hits==item[3])
    print("RHYTHM",item[1],item[2],hits,item[3])
end
__clock_ms=0
reset()
local first=at(400)
local duplicate=at(400)
local nextBeat=at(1400)
assert(first==1 and duplicate==1 and nextBeat==2)
print("RHYTHM_DUPLICATE",first,duplicate,nextBeat)
'''


def run_luau(source: Path, test: str, out: Path, luau_cli: Path, logger: Logger, label: str) -> tuple[str, int]:
    harness = LUA_STUB
    source_text = source.read_text(encoding="utf-8")
    if "rhythm" in label:
        harness = "local __clock_ms=0\n" + harness
        source_text = source_text.replace("return math.floor(os.clock() * 1000)", "return __clock_ms", 1)
    test_file = out / "harness" / f"{label}.luau"
    test_file.parent.mkdir(parents=True, exist_ok=True)
    test_file.write_text(harness + source_text + test, encoding="utf-8")
    command = [str(luau_cli), str(test_file)]
    logger.write(f"COMMAND {luau_cli} {test_file}")
    process = subprocess.run(command, capture_output=True, text=True, timeout=90)
    (out / "harness" / f"{label}.stdout.log").write_text(process.stdout, encoding="utf-8")
    (out / "harness" / f"{label}.stderr.log").write_text(process.stderr, encoding="utf-8")
    return process.stdout, process.returncode


def parse_luau_adventure(output: str, seed: int) -> list[dict[str, Any]]:
    rows = []
    for line in output.splitlines():
        if not line.startswith("ADVENTURE\t"):
            continue
        fields = line.split("\t")
        expect(len(fields) == 6, f"Luau seed={seed}: 列数")
        _, printed_seed, route, scores, result, restart = fields
        expect(int(printed_seed) == seed, f"Luau seed={seed}: seed")
        rows.append({"seed": seed, "route": route_label(int(route)), "questions": "|".join(QUESTIONS), "scores": scores, "result": result, "restart": restart})
    expect(len(rows) == 8, f"Luau seed={seed}: 8経路ではなく{len(rows)}経路")
    return rows


def write_csv(path: Path, rows: list[dict[str, Any]]) -> None:
    fields = ["seed", "route", "web_questions", "web_scores", "web_result", "web_restart", "luau_questions", "luau_scores", "luau_result", "luau_restart", "status"]
    with path.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)


def check_mutants(web_rhythm: Path, luau_rhythm: Path, out: Path, luau_cli: Path, logger: Logger) -> dict[str, str]:
    mutants = out / "mutants"
    mutants.mkdir(parents=True, exist_ok=True)

    web_text = web_rhythm.read_text(encoding="utf-8")
    old_web = "&&beat!==last)"
    expect(old_web in web_text, "Web変異点が見つかりません")
    bad_web = mutants / "web-rhythm-duplicate.html"
    bad_web.write_text(web_text.replace(old_web, "&&true)", 1), encoding="utf-8")
    web_failed = False
    try:
        run_web_rhythm(bad_web)
    except CheckFailure:
        web_failed = True
    expect(web_failed, "Webの重複加点変異を検出できませんでした")
    logger.write("MUTANT web duplicate-hit: detected (expected failure)")

    luau_text = luau_rhythm.read_text(encoding="utf-8")
    old_luau = "if halfIndex == rhythmLastHit then return end"
    expect(old_luau in luau_text, "Luau変異点が見つかりません")
    bad_luau = mutants / "luau-rhythm-duplicate.lua"
    bad_luau.write_text(luau_text.replace(old_luau, "if false then return end", 1), encoding="utf-8")
    _, returncode = run_luau(bad_luau, rhythm_luau_test(), out, luau_cli, logger, "mutant-rhythm")
    expect(returncode != 0, "Luauの重複加点変異を検出できませんでした")
    logger.write("MUTANT luau duplicate-hit: detected (expected failure)")
    return {"web": "detected", "luau": "detected"}


def main() -> int:
    args = parse_args()
    repo = args.repo.resolve()
    out = args.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    logger = Logger(out / "run.log")
    (out / "commands.log").write_text("python3 " + " ".join(sys.argv) + "\n", encoding="utf-8")
    logger.write("repo=" + str(repo))
    logger.write("out=" + str(out))
    logger.write("seeds=" + str(len(SEEDS)) + " cases=" + str(len(SEEDS) * 8))

    if args.skip_generate:
        web_paths = resolve_artifacts(args.web, "web-*.html", SEEDS)
        luau_paths = resolve_artifacts(args.luau, "luau-*.lua", SEEDS)
        rhythm_web = out / "web-rhythm-953.html"
        rhythm_luau = out / "luau-rhythm-953.lua"
        expect(rhythm_web.exists() and rhythm_luau.exists(), "--skip-generate ではリズム生成物も必要です")
    else:
        web_paths, luau_paths, rhythm_web, rhythm_luau = node_generate(repo, out, DEFAULT_SPEC, logger)
        logger.write("generated Web/Luau artifacts from current changed generators")

    web_rows: list[dict[str, Any]] = []
    luau_rows: list[dict[str, Any]] = []
    for seed in SEEDS:
        logger.write(f"ADVENTURE seed={seed} Web start")
        if seed == SEEDS[0]:
            web_rows.extend(run_web_adventure_batch(web_paths))
            logger.write(f"ADVENTURE Web pass {len(web_rows)}/800")
        stdout, returncode = run_luau(luau_paths[seed], adventure_luau_test(seed), out, args.luau_cli, logger, f"adventure-{seed}")
        expect(returncode == 0, f"Luau seed={seed} が失敗しました")
        luau_rows.extend(parse_luau_adventure(stdout, seed))
        logger.write(f"ADVENTURE seed={seed} Luau pass 8/8")

    expect(len(web_rows) == 800 and len(luau_rows) == 800, "800経路の行数")
    web_keys = {(row["seed"], row["route"]): row for row in web_rows}
    luau_keys = {(row["seed"], row["route"]): row for row in luau_rows}
    combined: list[dict[str, Any]] = []
    for key in sorted(web_keys):
        web = web_keys[key]
        luau = luau_keys.get(key)
        expect(luau is not None, f"Luau行がありません {key}")
        expect(web["result"] == luau["result"], f"結末不一致 {key}")
        expect(web["scores"] == luau["scores"], f"途中得点不一致 {key}")
        expect(luau["restart"] == "restart", f"Luau再開未確認 {key}")
        combined.append({
            "seed": key[0], "route": key[1],
            "web_questions": web["questions"], "web_scores": web["scores"], "web_result": web["result"], "web_restart": web["restart"],
            "luau_questions": luau["questions"], "luau_scores": luau["scores"], "luau_result": luau["result"], "luau_restart": luau["restart"],
            "status": "pass",
        })
    write_csv(out / "adventure-parity.csv", combined)
    treasure = sum(row["web_result"] == TREASURE_END for row in combined)
    port = sum(row["web_result"] == PORT_END for row in combined)
    expect((treasure, port) == (400, 400), f"全体の宝/港={treasure}/{port}")
    for seed in SEEDS:
        count = sum(row["web_result"] == TREASURE_END for row in combined if row["seed"] == seed)
        expect(count == 4, f"seed={seed} の宝/港が4:4ではありません")
    logger.write(f"ADVENTURE PASS seeds={len(SEEDS)} cases={len(combined)} treasure={treasure} port={port}")

    logger.write("RHYTHM Web start")
    web_rhythm = run_web_rhythm(rhythm_web)
    (out / "rhythm-web.json").write_text(json.dumps(web_rhythm, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    logger.write("RHYTHM Web PASS boundary=399/400/401/410/599/600/601 duplicate=1 next=2")
    stdout, returncode = run_luau(rhythm_luau, rhythm_luau_test(), out, args.luau_cli, logger, "rhythm-953")
    expect(returncode == 0, "Luau rhythm が失敗しました")
    (out / "rhythm-luau.stdout.log").write_text(stdout, encoding="utf-8")
    logger.write("RHYTHM Luau PASS boundary=399/400/401/410/599/600/601 duplicate=1 next=2")

    mutants = {"web": "skipped", "luau": "skipped"}
    if not args.skip_mutant:
        mutants = check_mutants(rhythm_web, rhythm_luau, out, args.luau_cli, logger)

    summary = {
        "seeds": len(SEEDS), "routes_per_seed": 8, "adventure_cases": len(combined),
        "treasure": treasure, "port": port, "questions": QUESTIONS,
        "rhythm_pace_ms": RHYTHM_PACE, "rhythm_window": [0.40, 0.60],
        "rhythm_boundary_ms": [399, 400, 401, 410, 599, 600, 601],
        "same_beat_duplicate_hits": 1, "next_beat_hits": 2, "mutants": mutants, "result": "pass",
    }
    (out / "summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    logger.write("PASS independent parity-check")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except CheckFailure as error:
        print("FAIL " + str(error), file=sys.stderr)
        raise SystemExit(1)
