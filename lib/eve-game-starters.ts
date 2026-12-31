import type { Target, Genre } from './eve-game-project.ts';
import { PORT_END, RHYTHM_MAX, RHYTHM_MIN, SCENE_QUESTIONS, TREASURE_END } from './eve-game-rules.ts';
import { createWorld, isWorld, type WorldKind } from './eve-game-world.ts';
import { androidRoute, iosRoute, robloxRoute, steamRoute, switchRoute } from './eve-game-route-starters.ts';

export type GameStarterSpec = {
  title: string;
  hero: string;
  prize: string;
  goal: number;
  pace: number;
  seed: number;
  choices: string[];
};

type StarterConfig = GameStarterSpec;

const starterTextPattern = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}A-Za-z0-9ー ]{1,24}$/u;

function validateStarterText(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() !== value || !starterTextPattern.test(value)) {
    throw new Error(`invalid_game_spec_${field}`);
  }
  return value;
}

function validateStarterInteger(value: unknown, field: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new Error(`invalid_game_spec_${field}`);
  }
  return value;
}

function normalizeStarterSpec(spec?: GameStarterSpec): StarterConfig {
  if (spec === undefined) {
    return {
      title: 'Eve Game Starter',
      hero: '星',
      prize: '星',
      goal: 5,
      pace: 2100,
      seed: 1,
      choices: ['左の道', '右の道', '左の道', '右の道', '左の道', '右の道'],
    };
  }
  if (typeof spec !== 'object' || spec === null || !Array.isArray(spec.choices) || spec.choices.length !== 6) {
    throw new Error('invalid_game_spec_choices');
  }
  return {
    title: validateStarterText(spec.title, 'title'),
    hero: validateStarterText(spec.hero, 'hero'),
    prize: validateStarterText(spec.prize, 'prize'),
    goal: validateStarterInteger(spec.goal, 'goal', 3, 9),
    pace: validateStarterInteger(spec.pace, 'pace', 900, 2400),
    seed: validateStarterInteger(spec.seed, 'seed', 1, 9999),
    choices: spec.choices.map((choice) => validateStarterText(choice, 'choices')),
  };
}

function starterLiteral(value: string): string {
  return JSON.stringify(value);
}

function starterChoiceLiterals(config: StarterConfig): string {
  return config.choices.map(starterLiteral).join(', ');
}

const adventureQuestions = SCENE_QUESTIONS.map(starterLiteral).join(', ');

const genreLabels: Record<Genre | WorldKind, string> = {
  action: 'アクション：動く星をタップ',
  puzzle: 'パズル：3組6枚のペア探し',
  adventure: 'アドベンチャー：3つの場面で道を選ぶ',
  rhythm: 'リズム：中央で止める',
  chain: '連鎖パズル：つなげて盤面を変える',
  jump: 'ジャンプ：足場を選んでゴールへ進む',
  rpg: 'RPG：調べて道具を使い、目的を果たす',
};

function assertGenre(value: string): asserts value is Genre {
  if (!Object.hasOwn(genreLabels, value)) throw new Error('unsupported_genre');
}

function startMarkdown(target: string, genre: Genre, instructions: string, config: StarterConfig): string {
  return [
    '# Eve ゲームスターター',
    '',
    `配信先: ${target}`,
    '',
    `作品名: ${config.title}`,
    `主人公: ${config.hero}`,
    `集める物: ${config.prize}`,
    isWorld(genre) ? '目標: 盤面や状況を見て操作を選び、ゴールへ進む' : genre === 'adventure' ? `目標: 3つの場面で道を選び、2回以上の正解で${config.prize}を見つける` : genre === 'puzzle' ? '目標: 3組をそろえる' : `目標回数: ${config.goal}`,
    ...(genre === 'rhythm' ? [`リズム往復: ${config.pace}ms`, `中央の${RHYTHM_MIN}〜${RHYTHM_MAX}%で止めると、片道につき1回加点されます。`] : []),
    '',
    instructions,
    '',
    'この雛形は選択したゲーム種類をローカルで試すためのものです。外部通信、課金、公開、配信先SDK、公開権限は含みません。',
    '',
    'ゲーム種類:',
    `- ${genreLabels[genre]}`,
    '',
    'クリア後に「もう一度」を選ぶと同じゲームを再遊できます。',
    ...(isWorld(genre) ? ['「しおりを挟む」で現在地を記録できます。ゲームを開いている間は「しおりから再開」で戻れます。'] : []),
    '',
  ].join('\n');
}

function steamMain(genre: Genre, config: StarterConfig): string {
  return String.raw`extends Node2D

const GENRE := ${starterLiteral(genre)}
const TITLE := ${starterLiteral(config.title)}
const HERO := ${starterLiteral(config.hero)}
const PRIZE := ${starterLiteral(config.prize)}
const GOAL := ${config.goal}
const PACE_MS := ${config.pace}
const STAGE_SEED := ${config.seed}
const ADVENTURE_CHOICES: Array[String] = [${starterChoiceLiterals(config)}]
const ADVENTURE_QUESTIONS: Array[String] = [${adventureQuestions}]
const RHYTHM_MIN := ${RHYTHM_MIN}
const RHYTHM_MAX := ${RHYTHM_MAX}
var cleared := false
var taps := 0
var star := Vector2(480, 260)
var cards: Array[String] = ["月", "月", "星", "星", "雲", "雲"]
var open_cards: Array[int] = []
var matched: Array[bool] = [false, false, false, false, false, false]
var adventure_step := 0
var adventure_path: Array[String] = []
var adventure_correct := 0
var adventure_ending := ""
var rhythm_clock := func() -> int: return Time.get_ticks_msec()
var rhythm_started_ms := 0
var rhythm_last_hit := -1
var rhythm_hits := 0
var rhythm_message := "中央でクリックまたはタップ"

func _ready() -> void:
    seed(STAGE_SEED)
    reset_game()

func reset_game() -> void:
    seed(STAGE_SEED)
    cleared = false
    taps = 0
    open_cards.clear()
    matched.fill(false)
    cards = ["月", "月", "星", "星", "雲", "雲"]
    cards.shuffle()
    adventure_step = 0
    adventure_path.clear()
    adventure_correct = 0
    adventure_ending = ""
    rhythm_hits = 0
    rhythm_message = "中央でクリックまたはタップ"
    rhythm_started_ms = rhythm_clock.call()
    rhythm_last_hit = -1
    if GENRE == "action":
        move_star()
    queue_redraw()

func move_star() -> void:
    star = Vector2(randf_range(80.0, 880.0), randf_range(120.0, 500.0))

func _process(_delta: float) -> void:
    if GENRE == "rhythm" and not cleared:
        queue_redraw()

func _unhandled_input(event: InputEvent) -> void:
    var point := Vector2.ZERO
    if event is InputEventMouseButton:
        if event.button_index != MOUSE_BUTTON_LEFT or not event.pressed:
            return
        point = event.position
    elif event is InputEventScreenTouch:
        if not event.pressed:
            return
        point = event.position
    else:
        return
    if cleared:
        reset_game()
        return
    match GENRE:
        "action": action_input(point)
        "puzzle": puzzle_input(point)
        "adventure": adventure_input(point)
        "rhythm": rhythm_input(point)

func action_input(point: Vector2) -> void:
    if point.distance_to(star) > 58.0:
        return
    taps += 1
    if taps >= GOAL:
        cleared = true
    else:
        move_star()
    queue_redraw()

func puzzle_input(point: Vector2) -> void:
    var index := puzzle_index(point)
    if index < 0 or matched[index] or open_cards.has(index):
        return
    open_cards.append(index)
    if open_cards.size() == 2:
        var first := open_cards[0]
        var second := open_cards[1]
        if cards[first] == cards[second]:
            matched[first] = true
            matched[second] = true
            open_cards.clear()
            var pairs := 0
            for item in matched:
                if item:
                    pairs += 1
            if pairs == cards.size():
                cleared = true
        else:
            open_cards = [second]
    queue_redraw()

func puzzle_index(point: Vector2) -> int:
    var origin := Vector2(120, 130)
    for index in range(6):
        var rect := Rect2(origin + Vector2(float(index % 3) * 190.0, float(index / 3) * 120.0), Vector2(160, 96))
        if rect.has_point(point):
            return index
    return -1

func adventure_input(point: Vector2) -> void:
    var side := -1
    if Rect2(80, 230, 360, 150).has_point(point):
        side = 0
    elif Rect2(520, 230, 360, 150).has_point(point):
        side = 1
    if side < 0 or adventure_step >= 3:
        return
    var index := adventure_step * 2 + side
    adventure_path.append(ADVENTURE_CHOICES[index])
    if side == ((STAGE_SEED >> adventure_step) & 1):
        adventure_correct += 1
    adventure_step += 1
    if adventure_step >= 3:
        adventure_ending = PRIZE + ${starterLiteral(TREASURE_END)} if adventure_correct >= 2 else ${starterLiteral(PORT_END)}
        cleared = true
    queue_redraw()

func rhythm_sample() -> Vector2i:
    var elapsed: int = rhythm_clock.call() - rhythm_started_ms
    var doubled := elapsed * 2
    @warning_ignore("integer_division")
    var half_index := doubled / PACE_MS
    var phase := doubled % PACE_MS
    var position := phase if half_index % 2 == 0 else PACE_MS - phase
    return Vector2i(half_index, position)

func rhythm_input(point: Vector2) -> void:
    var bar := Rect2(100, 230, 760, 44)
    if not bar.has_point(point):
        return
    var sample := rhythm_sample()
    if sample.x == rhythm_last_hit:
        return
    if RHYTHM_MIN * PACE_MS <= sample.y * 100 and sample.y * 100 <= RHYTHM_MAX * PACE_MS:
        rhythm_last_hit = sample.x
        rhythm_hits += 1
        rhythm_message = "成功！"
        if rhythm_hits >= GOAL:
            cleared = true
    else:
        rhythm_message = "中心から少し離れました"
    queue_redraw()

func _draw() -> void:
    draw_rect(Rect2(Vector2.ZERO, get_viewport_rect().size), Color("10172a"))
    draw_string(ThemeDB.fallback_font, Vector2(32, 48), TITLE, HORIZONTAL_ALIGNMENT_LEFT, -1, 28, Color("f4f7ff"))
    if cleared:
        draw_string(ThemeDB.fallback_font, Vector2(32, 92), "クリア！クリックまたはタップで再遊", HORIZONTAL_ALIGNMENT_LEFT, -1, 24, Color("ffd166"))
        if GENRE == "adventure":
            draw_string(ThemeDB.fallback_font, Vector2(32, 150), adventure_ending, HORIZONTAL_ALIGNMENT_LEFT, -1, 28, Color("ffffff"))
        return
    match GENRE:
        "action": draw_action()
        "puzzle": draw_puzzle()
        "adventure": draw_adventure()
        "rhythm": draw_rhythm()

func draw_action() -> void:
    draw_string(ThemeDB.fallback_font, Vector2(32, 92), "%s が %s を集める  %d / %d" % [HERO, PRIZE, taps, GOAL], HORIZONTAL_ALIGNMENT_LEFT, -1, 22, Color("c8d6ff"))
    draw_string(ThemeDB.fallback_font, star + Vector2(-24, 16), "★", HORIZONTAL_ALIGNMENT_LEFT, -1, 54, Color("ffd166"))

func draw_puzzle() -> void:
    draw_string(ThemeDB.fallback_font, Vector2(32, 92), "%s：%s と %s のペア探し" % [HERO, PRIZE, TITLE], HORIZONTAL_ALIGNMENT_LEFT, -1, 22, Color("c8d6ff"))
    var origin := Vector2(120, 130)
    for index in range(6):
        var rect := Rect2(origin + Vector2(float(index % 3) * 190.0, float(index / 3) * 120.0), Vector2(160, 96))
        var face_up := matched[index] or open_cards.has(index)
        draw_rect(rect, Color("34466e") if face_up else Color("202b47"), true)
        draw_rect(rect, Color("92a8d8"), false, 3.0)
        draw_string(ThemeDB.fallback_font, rect.position + Vector2(66, 60), cards[index] if face_up else "？", HORIZONTAL_ALIGNMENT_LEFT, -1, 32, Color("ffffff"))

func draw_adventure() -> void:
    draw_string(ThemeDB.fallback_font, Vector2(32, 92), "%s の道  %d / 3" % [HERO, adventure_step], HORIZONTAL_ALIGNMENT_LEFT, -1, 22, Color("c8d6ff"))
    draw_string(ThemeDB.fallback_font, Vector2(32, 150), ADVENTURE_QUESTIONS[adventure_step], HORIZONTAL_ALIGNMENT_LEFT, -1, 28, Color("ffffff"))
    for side in range(2):
        var rect := Rect2(80 + side * 440, 230, 360, 150)
        draw_rect(rect, Color("34466e") if side == 0 else Color("4c3f70"), true)
        draw_string(ThemeDB.fallback_font, rect.position + Vector2(12, 82), ADVENTURE_CHOICES[adventure_step * 2 + side], HORIZONTAL_ALIGNMENT_CENTER, 336, 22, Color("ffffff"))
    if adventure_path.size() > 0:
        draw_string(ThemeDB.fallback_font, Vector2(32, 450), "選択: " + str(adventure_path), HORIZONTAL_ALIGNMENT_LEFT, -1, 20, Color("b9c7ee"))

func draw_rhythm() -> void:
    draw_string(ThemeDB.fallback_font, Vector2(32, 92), "中央で止める  %d / %d  往復 %dms" % [rhythm_hits, GOAL, PACE_MS], HORIZONTAL_ALIGNMENT_LEFT, -1, 22, Color("c8d6ff"))
    var bar := Rect2(100, 230, 760, 44)
    draw_rect(bar, Color("202b47"), true)
    draw_rect(Rect2(100 + 760 * RHYTHM_MIN / 100.0, 230, 760 * (RHYTHM_MAX - RHYTHM_MIN) / 100.0, 44), Color("385d52"), true)
    var x := 100 + 760 * float(rhythm_sample().y) / PACE_MS
    draw_circle(Vector2(x, 252), 24, Color("ffd166"))
    draw_string(ThemeDB.fallback_font, Vector2(100, 330), rhythm_message, HORIZONTAL_ALIGNMENT_LEFT, -1, 20, Color("ffffff"))
`;
}

function steamStarter(genre: Genre, config: StarterConfig): Record<string, string> {
  return {
    'project.godot': String.raw`; Engine configuration file.
; This local Godot 4 starter does not contain Steamworks or publishing credentials.
config_version=5

[application]
config/name="${config.title}"
run/main_scene="res://Main.tscn"

[display]
window/size/viewport_width=960
window/size/viewport_height=540
window/size/window_width_override=960
window/size/window_height_override=540

[rendering]
renderer/rendering_method="gl_compatibility"
renderer/rendering_method.mobile="gl_compatibility"
`,
    'Main.tscn': String.raw`; Godot 4 scene for the local starter.
[gd_scene load_steps=2 format=3]

[ext_resource path="res://main.gd" type="Script" id="1_main"]

[node name="Main" type="Node2D"]
script = ExtResource("1_main")
`,
    'main.gd': isWorld(genre) ? steamRoute({ title: config.title, genre, world: createWorld(genre, config) }) : steamMain(genre, config),
    'START.md': startMarkdown('Steam / Godot 4', genre, 'Godot 4でこのフォルダをプロジェクトとして開き、Main.tscnを実行してください。`main.gd`は選択済みのゲーム種類を描画し、マウスとタッチ入力をローカルで処理します。', config),
  };
}

function robloxMain(genre: Genre, config: StarterConfig): string {
  return String.raw`local GENRE = "${genre}"
local TITLE = ${starterLiteral(config.title)}
local HERO = ${starterLiteral(config.hero)}
local PRIZE = ${starterLiteral(config.prize)}
local GOAL = ${config.goal}
local PACE_MS = ${config.pace}
local STAGE_SEED = ${config.seed}
local ADVENTURE_CHOICES = { ${starterChoiceLiterals(config)} }
local ADVENTURE_QUESTIONS = { ${adventureQuestions} }
local RHYTHM_MIN = ${RHYTHM_MIN}
local RHYTHM_MAX = ${RHYTHM_MAX}
local rng = Random.new(STAGE_SEED)
local player = game:GetService("Players").LocalPlayer
local runService = game:GetService("RunService")
local playerGui = player:WaitForChild("PlayerGui")

local oldGui = playerGui:FindFirstChild("EveGameStarter")
if oldGui then oldGui:Destroy() end

local gui = Instance.new("ScreenGui")
gui.Name = "EveGameStarter"
gui.ResetOnSpawn = false
gui.Parent = playerGui

local root = Instance.new("Frame")
root.Size = UDim2.fromScale(0.82, 0.78)
root.Position = UDim2.fromScale(0.09, 0.11)
root.BackgroundColor3 = Color3.fromRGB(16, 23, 42)
root.Parent = gui

local title = Instance.new("TextLabel")
title.Size = UDim2.fromScale(1, 0.12)
title.BackgroundTransparency = 1
title.Text = TITLE
title.TextColor3 = Color3.fromRGB(244, 247, 255)
title.TextScaled = true
title.Font = Enum.Font.GothamBold
title.Parent = root

local status = Instance.new("TextLabel")
status.Size = UDim2.fromScale(0.9, 0.11)
status.Position = UDim2.fromScale(0.05, 0.13)
status.BackgroundTransparency = 1
status.TextColor3 = Color3.fromRGB(200, 214, 255)
status.TextScaled = true
status.Font = Enum.Font.Gotham
status.Parent = root

local function makeButton(text, position, size, parent)
    local button = Instance.new("TextButton")
    button.Text = text
    button.Position = position
    button.Size = size
    button.BackgroundColor3 = Color3.fromRGB(52, 70, 110)
    button.TextColor3 = Color3.fromRGB(255, 255, 255)
    button.TextScaled = true
    button.Font = Enum.Font.GothamBold
    button.Parent = parent
    return button
end

local cleared = false
local taps = 0
local star = makeButton("★", UDim2.fromScale(0.45, 0.45), UDim2.fromOffset(72, 72), root)
star.BackgroundColor3 = Color3.fromRGB(255, 209, 102)
star.TextColor3 = Color3.fromRGB(30, 35, 55)

local grid = Instance.new("Frame")
grid.Size = UDim2.fromScale(0.76, 0.54)
grid.Position = UDim2.fromScale(0.12, 0.27)
grid.BackgroundTransparency = 1
grid.Parent = root
local gridLayout = Instance.new("UIGridLayout")
gridLayout.CellSize = UDim2.fromScale(0.3, 0.42)
gridLayout.CellPadding = UDim2.fromScale(0.05, 0.08)
gridLayout.Parent = grid
local cards = {}
for index = 1, 6 do
    cards[index] = makeButton("？", UDim2.new(), UDim2.new(), grid)
end

local choiceButtons = {}
for index = 1, 2 do
    choiceButtons[index] = makeButton("", UDim2.fromScale(0.08 + (index - 1) * 0.46, 0.4), UDim2.fromScale(0.38, 0.18), root)
end

local rhythmBar = Instance.new("Frame")
rhythmBar.Size = UDim2.fromScale(0.76, 0.08)
rhythmBar.Position = UDim2.fromScale(0.12, 0.42)
rhythmBar.BackgroundColor3 = Color3.fromRGB(32, 43, 71)
rhythmBar.Parent = root
local rhythmCenter = Instance.new("Frame")
rhythmCenter.Size = UDim2.fromScale((RHYTHM_MAX - RHYTHM_MIN) / 100, 1)
rhythmCenter.Position = UDim2.fromScale(RHYTHM_MIN / 100, 0)
rhythmCenter.BackgroundColor3 = Color3.fromRGB(56, 93, 82)
rhythmCenter.Parent = rhythmBar
local rhythmMarker = Instance.new("Frame")
rhythmMarker.Size = UDim2.fromOffset(22, 22)
rhythmMarker.AnchorPoint = Vector2.new(0.5, 0.5)
rhythmMarker.BackgroundColor3 = Color3.fromRGB(255, 209, 102)
rhythmMarker.Parent = rhythmBar
local stopButton = makeButton("中央で止める", UDim2.fromScale(0.28, 0.56), UDim2.fromScale(0.44, 0.14), root)

local replay = makeButton("もう一度", UDim2.fromScale(0.32, 0.82), UDim2.fromScale(0.36, 0.11), root)
replay.Visible = false

local function moveStar()
    star.Position = UDim2.fromScale(rng:NextNumber(0.12, 0.84), rng:NextNumber(0.25, 0.72))
end

local puzzleSymbols = { "月", "月", "星", "星", "雲", "雲" }
local firstCard = nil
local matched = {}
local adventureStep = 0
local adventureCorrect = 0
local rhythmHits = 0
local rhythmLastHit = -1

local function rhythmMilliseconds()
    return math.floor(os.clock() * 1000)
end

local rhythmStarted = rhythmMilliseconds()

local function shuffle(list)
    for index = #list, 2, -1 do
        local other = rng:NextInteger(1, index)
        list[index], list[other] = list[other], list[index]
    end
end

local path = {}

local function clearGame()
    cleared = true
    status.Text = "クリア！もう一度を選んでください"
    replay.Visible = true
end

local function updateChoices()
    for index, button in ipairs(choiceButtons) do
        button.Visible = GENRE == "adventure" and adventureStep < 3
        if button.Visible then button.Text = ADVENTURE_CHOICES[adventureStep * 2 + index] end
    end
end

local function chooseAdventure(index)
    if cleared or GENRE ~= "adventure" or adventureStep >= 3 or (index ~= 1 and index ~= 2) then return end
    table.insert(path, ADVENTURE_CHOICES[adventureStep * 2 + index])
    if index - 1 == bit32.band(bit32.rshift(STAGE_SEED, adventureStep), 1) then adventureCorrect += 1 end
    adventureStep += 1
    updateChoices()
    if adventureStep >= 3 then
        clearGame()
        status.Text = if adventureCorrect >= 2 then PRIZE .. ${starterLiteral(TREASURE_END)} else ${starterLiteral(PORT_END)}
    else
        status.Text = ADVENTURE_QUESTIONS[adventureStep + 1] .. "\n" .. table.concat(path, " → ")
    end
end

local function reset()
    cleared = false
    taps = 0
    firstCard = nil
    matched = {}
    adventureStep = 0
    adventureCorrect = 0
    path = {}
    rhythmHits = 0
    rhythmLastHit = -1
    rhythmStarted = rhythmMilliseconds()
    rhythmMarker.Position = UDim2.fromScale(0, 0.5)
    replay.Visible = false
    star.Visible = GENRE == "action"
    grid.Visible = GENRE == "puzzle"
    updateChoices()
    rhythmBar.Visible = GENRE == "rhythm"
    stopButton.Visible = GENRE == "rhythm"
    if GENRE == "action" then
        status.Text = HERO .. " が " .. PRIZE .. " を集める  0 / " .. tostring(GOAL)
        moveStar()
    elseif GENRE == "puzzle" then
        shuffle(puzzleSymbols)
        for index = 1, 6 do
            cards[index].Text = "？"
            cards[index].AutoButtonColor = true
        end
        status.Text = HERO .. " と " .. PRIZE .. " のペア探し"
    elseif GENRE == "adventure" then
        status.Text = ADVENTURE_QUESTIONS[1]
    else
        status.Text = "中央で止める  0 / " .. tostring(GOAL) .. "  往復 " .. tostring(PACE_MS) .. "ms"
    end
end

star.Activated:Connect(function()
    if cleared or GENRE ~= "action" then return end
    taps += 1
    if taps >= GOAL then clearGame() else moveStar() end
    status.Text = HERO .. " が " .. PRIZE .. " を集める  " .. tostring(taps) .. " / " .. tostring(GOAL)
end)

for index = 1, 6 do
    cards[index].Activated:Connect(function()
        if cleared or GENRE ~= "puzzle" or matched[index] or cards[index].Text ~= "？" then return end
        cards[index].Text = puzzleSymbols[index]
        if firstCard == nil then
            firstCard = index
            return
        end
        if puzzleSymbols[firstCard] == puzzleSymbols[index] then
            matched[firstCard] = true
            matched[index] = true
            firstCard = nil
            local matchedCards = 0
            for _ in pairs(matched) do matchedCards += 1 end
            if matchedCards == 6 then clearGame() end
        else
            cards[firstCard].Text = "？"
            cards[index].Text = "？"
            firstCard = nil
        end
    end)
end

for index, button in ipairs(choiceButtons) do
    local choiceIndex = index
    button.Activated:Connect(function() chooseAdventure(choiceIndex) end)
end

local function rhythmSample()
    local elapsed = rhythmMilliseconds() - rhythmStarted
    local doubled = elapsed * 2
    local halfIndex = math.floor(doubled / PACE_MS)
    local phase = doubled % PACE_MS
    return halfIndex, if halfIndex % 2 == 0 then phase else PACE_MS - phase
end

stopButton.Activated:Connect(function()
    if cleared or GENRE ~= "rhythm" then return end
    local halfIndex, position = rhythmSample()
    if halfIndex == rhythmLastHit then return end
    if RHYTHM_MIN * PACE_MS <= position * 100 and position * 100 <= RHYTHM_MAX * PACE_MS then
        rhythmLastHit = halfIndex
        rhythmHits += 1
        status.Text = "成功！中央で止める  " .. tostring(rhythmHits) .. " / " .. tostring(GOAL)
        if rhythmHits >= GOAL then clearGame() end
    else
        status.Text = "もう少し中央で止める  " .. tostring(rhythmHits) .. " / " .. tostring(GOAL)
    end
end)

replay.Activated:Connect(reset)

runService.RenderStepped:Connect(function()
    if GENRE == "rhythm" and not cleared then
        local _, position = rhythmSample()
        rhythmMarker.Position = UDim2.fromScale(position / PACE_MS, 0.5)
    end
end)

reset()
`;
}

function robloxStarter(genre: Genre, config: StarterConfig): Record<string, string> {
  return {
    'EveGame.client.lua': isWorld(genre) ? robloxRoute({ title: config.title, genre, world: createWorld(genre, config) }) : robloxMain(genre, config),
    'START.md': startMarkdown('Roblox Studio / Luau', genre, 'Roblox StudioでStarterPlayer > StarterPlayerScriptsにLocalScriptを追加し、`EveGame.client.lua`の内容を貼り付けてPlayを押してください。公開設定や外部サービス接続は行いません。', config),
  };
}

function iosMain(genre: Genre, config: StarterConfig): string {
  return String.raw`import SwiftUI
import Foundation

private let gameTitle = ${starterLiteral(config.title)}
private let gameHero = ${starterLiteral(config.hero)}
private let gamePrize = ${starterLiteral(config.prize)}
private let gameGoal = ${config.goal}
private let gamePaceMilliseconds = ${config.pace}
private let gameSeed: UInt64 = ${config.seed}
private let adventureChoices = [${starterChoiceLiterals(config)}]
private let adventureQuestions = [${adventureQuestions}]
private let rhythmMin = ${RHYTHM_MIN}
private let rhythmMax = ${RHYTHM_MAX}

private func rhythmMilliseconds() -> Int {
    Int(ProcessInfo.processInfo.systemUptime * 1000)
}

private enum GameGenre {
    case action
    case puzzle
    case adventure
    case rhythm
}

@main
struct EveGameApp: App {
    var body: some Scene {
        WindowGroup {
            GameView()
        }
    }
}

struct GameView: View {
    private let genre: GameGenre = .${genre}
    @State private var cleared = false
    @State private var status = ""
    @State private var taps = 0
    @State private var starX: CGFloat = 140
    @State private var starY: CGFloat = 140
    @State private var cards = ["月", "月", "星", "星", "雲", "雲"]
    @State private var faceUp = Array(repeating: false, count: 6)
    @State private var matched = Array(repeating: false, count: 6)
    @State private var firstCard: Int?
    @State private var adventureStep = 0
    @State private var adventureCorrect = 0
    @State private var path: [String] = []
    @State private var rhythmHits = 0
    @State private var rhythmLastHit = -1
    @State private var rhythmStarted = rhythmMilliseconds()
    @State private var stoppedMarker = 0.0
    @State private var randomState: UInt64 = gameSeed

    private var title: String {
        switch genre {
        case .action: return "\(gameHero) が \(gamePrize) を集める \(gameGoal)回"
        case .puzzle: return "同じ絵柄を3組そろえる"
        case .adventure: return "3つの場面で道を選ぶ"
        case .rhythm: return "中央で\(gameGoal)回止める"
        }
    }

    var body: some View {
        VStack(spacing: 16) {
            Text(gameTitle).font(.title2.bold())
            Text(title).font(.headline)
            Text(status).foregroundStyle(.secondary).frame(minHeight: 28)
            gameContent
            if cleared {
                Button("もう一度") { reset() }.buttonStyle(.borderedProminent)
            }
        }
        .padding()
        .onAppear { reset() }
    }

    @ViewBuilder
    private var gameContent: some View {
        switch genre {
        case .action: actionView
        case .puzzle: puzzleView
        case .adventure: adventureView
        case .rhythm: rhythmView
        }
    }

    private var actionView: some View {
        GeometryReader { geometry in
            ZStack {
                RoundedRectangle(cornerRadius: 18).fill(Color.indigo.opacity(0.25))
                if cleared {
                    Text("クリア！").font(.largeTitle.bold()).foregroundStyle(.yellow)
                } else {
                    Button("★") { actionTap(in: geometry.size) }
                        .font(.system(size: 52))
                        .foregroundStyle(.yellow)
                        .position(x: starX, y: starY)
                }
            }
            .onAppear { randomizeStar(in: geometry.size) }
        }
        .frame(height: 320)
    }

    private var puzzleView: some View {
        LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible()), GridItem(.flexible())], spacing: 12) {
            ForEach(cards.indices, id: \.self) { index in
                Button { chooseCard(index) } label: {
                    Text(faceUp[index] || matched[index] ? cards[index] : "？")
                        .font(.title)
                        .frame(maxWidth: .infinity, minHeight: 72)
                        .background(matched[index] ? Color.green.opacity(0.35) : Color.indigo.opacity(0.25))
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                }
                .disabled(matched[index])
            }
        }
        .frame(maxWidth: 360)
    }

    private var adventureView: some View {
        VStack(spacing: 14) {
            Text("\(gameHero) の道  \(adventureStep) / 3").font(.title3)
            if adventureStep < adventureQuestions.count {
                Text(adventureQuestions[adventureStep])
                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
                    ForEach(Array(adventureChoices.dropFirst(adventureStep * 2).prefix(2).enumerated()), id: \.offset) { index, choice in
                        Button(choice) { chooseAdventure(index) }
                            .frame(maxWidth: .infinity, minHeight: 76)
                            .background(index.isMultiple(of: 2) ? Color.indigo.opacity(0.25) : Color.purple.opacity(0.25))
                            .clipShape(RoundedRectangle(cornerRadius: 14))
                    }
                }
            }
            if !path.isEmpty {
                Text(path.joined(separator: " → ")).foregroundStyle(.secondary)
            }
        }
        .frame(maxWidth: 420)
    }

    private var rhythmView: some View {
        VStack(spacing: 14) {
            TimelineView(.animation(minimumInterval: 0.03)) { _ in
                GeometryReader { geometry in
                    let current = cleared ? stoppedMarker : Double(rhythmSample(at: rhythmMilliseconds()).position) / Double(gamePaceMilliseconds)
                    ZStack(alignment: .leading) {
                        Capsule().fill(Color.indigo.opacity(0.25)).frame(height: 44)
                        Capsule().fill(Color.green.opacity(0.35))
                            .frame(width: geometry.size.width * CGFloat(rhythmMax - rhythmMin) / 100, height: 44)
                            .offset(x: geometry.size.width * CGFloat(rhythmMin) / 100)
                        Circle().fill(.yellow).frame(width: 30, height: 30)
                            .offset(x: geometry.size.width * CGFloat(current) - 15)
                    }
                }
            }
            .frame(height: 44)
            Button("中央で止める") { stopRhythm() }.buttonStyle(.borderedProminent).disabled(cleared)
            Text("成功  \(rhythmHits) / \(gameGoal)（往復 \(gamePaceMilliseconds)ms）")
        }
        .frame(maxWidth: 420)
    }

    private func reset() {
        cleared = false
        taps = 0
        status = ""
        randomState = gameSeed
        cards = shuffleCards(["月", "月", "星", "星", "雲", "雲"])
        faceUp = Array(repeating: false, count: 6)
        matched = Array(repeating: false, count: 6)
        firstCard = nil
        adventureStep = 0
        adventureCorrect = 0
        path = []
        rhythmHits = 0
        rhythmLastHit = -1
        rhythmStarted = rhythmMilliseconds()
        stoppedMarker = 0
    }

    private func actionTap(in size: CGSize) {
        guard !cleared else { return }
        taps += 1
        if taps >= gameGoal { clearGame(); return }
        randomizeStar(in: size)
        status = "\(gameHero) が \(gamePrize) を集める \(taps) / \(gameGoal)"
    }

    private func randomizeStar(in size: CGSize) {
        starX = CGFloat(50 + nextRandom() * Double(max(50, size.width - 100)))
        starY = CGFloat(50 + nextRandom() * Double(max(50, size.height - 100)))
    }

    private func nextRandom() -> Double {
        randomState = randomState &* 6364136223846793005 &+ 1
        return Double(randomState % 10_000) / 10_000.0
    }

    private func shuffleCards(_ source: [String]) -> [String] {
        var result = source
        if result.count > 1 {
            for index in stride(from: result.count - 1, through: 1, by: -1) {
                let other = Int(nextRandom() * Double(index + 1))
                result.swapAt(index, other)
            }
        }
        return result
    }

    private func chooseCard(_ index: Int) {
        guard !cleared, !matched[index], !faceUp[index] else { return }
        faceUp[index] = true
        if let first = firstCard {
            if cards[first] == cards[index] {
                matched[first] = true
                matched[index] = true
                firstCard = nil
                if matched.allSatisfy({ $0 }) { clearGame() }
            } else {
                faceUp[first] = false
                faceUp[index] = false
                firstCard = nil
            }
        } else {
            firstCard = index
        }
    }

    private func chooseAdventure(_ side: Int) {
        guard !cleared, adventureStep < adventureQuestions.count, (0...1).contains(side) else { return }
        path.append(adventureChoices[adventureStep * 2 + side])
        if UInt64(side) == ((gameSeed >> adventureStep) & 1) { adventureCorrect += 1 }
        adventureStep += 1
        if adventureStep >= 3 {
            clearGame()
            status = adventureCorrect >= 2 ? gamePrize + ${starterLiteral(TREASURE_END)} : ${starterLiteral(PORT_END)}
        }
    }

    private func rhythmSample(at now: Int) -> (half: Int, position: Int) {
        let doubled = (now - rhythmStarted) * 2
        let half = doubled / gamePaceMilliseconds
        let phase = doubled % gamePaceMilliseconds
        return (half, half.isMultiple(of: 2) ? phase : gamePaceMilliseconds - phase)
    }

    private func stopRhythm(at now: Int = rhythmMilliseconds()) {
        guard !cleared else { return }
        let sample = rhythmSample(at: now)
        guard sample.half != rhythmLastHit else { return }
        if rhythmMin * gamePaceMilliseconds <= sample.position * 100 && sample.position * 100 <= rhythmMax * gamePaceMilliseconds {
            rhythmLastHit = sample.half
            rhythmHits += 1
            status = "成功！"
            if rhythmHits >= gameGoal {
                stoppedMarker = Double(sample.position) / Double(gamePaceMilliseconds)
                clearGame()
            }
        } else {
            status = "もう少し中央"
        }
    }

    private func clearGame() {
        cleared = true
        status = "クリア！"
    }
}
`;
}

function iosStarter(genre: Genre, config: StarterConfig): Record<string, string> {
  return {
    'EveGameApp.swift': isWorld(genre) ? iosRoute({ title: config.title, genre, world: createWorld(genre, config) }) : iosMain(genre, config),
    'START.md': startMarkdown('iOS / SwiftUI', genre, 'XcodeでiOS Appプロジェクトを作り、生成されたAppファイルを`EveGameApp.swift`で置き換えて実行してください。Appleの配信契約、署名、App Store接続は含みません。', config),
  };
}

function androidMain(genre: Genre, config: StarterConfig): string {
  return String.raw`package com.example.evegame

import android.app.Activity
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.os.Bundle
import android.os.SystemClock
import android.view.MotionEvent
import android.view.View
import kotlin.math.abs

class MainActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(EveGameView(this))
    }
}

private class EveGameView(context: Context) : View(context) {
    private val genre = "${genre}"
    private val gameTitle = ${starterLiteral(config.title)}
    private val gameHero = ${starterLiteral(config.hero)}
    private val gamePrize = ${starterLiteral(config.prize)}
    private val gameGoal = ${config.goal}
    private val gamePaceMilliseconds = ${config.pace}L
    private val gameSeed = ${config.seed}L
    private val adventureChoices = listOf(${starterChoiceLiterals(config)})
    private val adventureQuestions = listOf(${adventureQuestions})
    private val rhythmMin = ${RHYTHM_MIN}
    private val rhythmMax = ${RHYTHM_MAX}
    private var randomState = gameSeed
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private var cleared = false
    private var taps = 0
    private var starX = 480f
    private var starY = 260f
    private var cards = mutableListOf("月", "月", "星", "星", "雲", "雲")
    private val faceUp = BooleanArray(6)
    private val matched = BooleanArray(6)
    private var firstCard = -1
    private var adventureStep = 0
    private var adventureCorrect = 0
    private var adventureEnding = ""
    private val adventurePath = mutableListOf<String>()
    private var rhythmHits = 0
    private var rhythmLastHit = -1L
    private var rhythmStart = SystemClock.uptimeMillis()
    private var message = ""

    init {
        resetGame()
        paint.typeface = android.graphics.Typeface.create("sans", android.graphics.Typeface.NORMAL)
    }

    override fun onSizeChanged(width: Int, height: Int, oldWidth: Int, oldHeight: Int) {
        super.onSizeChanged(width, height, oldWidth, oldHeight)
        if (genre == "action") moveStar()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        canvas.drawColor(Color.rgb(16, 23, 42))
        drawText(canvas, gameTitle, 32f, 48f, 28f, Color.WHITE)
        if (cleared) {
            drawText(canvas, "クリア！ 画面をタップして再遊", 32f, 94f, 24f, Color.rgb(255, 209, 102))
            if (genre == "adventure") drawText(canvas, adventureEnding, 32f, 140f, 28f, Color.WHITE)
            return
        }
        when (genre) {
            "action" -> drawAction(canvas)
            "puzzle" -> drawPuzzle(canvas)
            "adventure" -> drawAdventure(canvas)
            "rhythm" -> drawRhythm(canvas)
        }
    }

    private fun drawAction(canvas: Canvas) {
        drawText(canvas, "$gameHero が $gamePrize を集める  $taps / $gameGoal", 32f, 94f, 22f, Color.rgb(200, 214, 255))
        paint.color = Color.rgb(255, 209, 102)
        paint.textSize = 56f
        paint.textAlign = Paint.Align.CENTER
        canvas.drawText("★", starX, starY, paint)
        paint.textAlign = Paint.Align.LEFT
    }

    private fun drawPuzzle(canvas: Canvas) {
        drawText(canvas, "$gameHero と $gamePrize のペア探し", 32f, 94f, 22f, Color.rgb(200, 214, 255))
        val originX = 100f
        val originY = 130f
        for (index in 0 until 6) {
            val rect = cardRect(index, originX, originY)
            paint.color = if (faceUp[index] || matched[index]) Color.rgb(52, 70, 110) else Color.rgb(32, 43, 71)
            canvas.drawRoundRect(rect, 12f, 12f, paint)
            drawCenteredText(canvas, if (faceUp[index] || matched[index]) cards[index] else "？", rect, 30f, Color.WHITE)
        }
    }

    private fun drawAdventure(canvas: Canvas) {
        drawText(canvas, "$gameHero の道  $adventureStep / 3", 32f, 94f, 22f, Color.rgb(200, 214, 255))
        drawText(canvas, adventureQuestions[adventureStep], 32f, 140f, 24f, Color.WHITE)
        for (side in 0..1) {
            val left = if (side == 0) 60f else width / 2f + 12f
            val right = if (side == 0) width / 2f - 12f else width - 60f
            drawCenteredText(canvas, adventureChoices[adventureStep * 2 + side], RectF(left, 180f, right, 360f), 24f, Color.WHITE)
        }
        if (adventurePath.isNotEmpty()) drawText(canvas, "選択: " + adventurePath.joinToString(" → "), 32f, 420f, 20f, Color.WHITE)
    }

    private fun drawRhythm(canvas: Canvas) {
        val bar = RectF(60f, 220f, width - 60f, 264f)
        paint.color = Color.rgb(32, 43, 71)
        canvas.drawRoundRect(bar, 20f, 20f, paint)
        paint.color = Color.rgb(56, 93, 82)
        canvas.drawRect(bar.left + bar.width() * rhythmMin / 100f, bar.top, bar.left + bar.width() * rhythmMax / 100f, bar.bottom, paint)
        val position = rhythmSample().second.toFloat() / gamePaceMilliseconds
        paint.color = Color.rgb(255, 209, 102)
        canvas.drawCircle(bar.left + bar.width() * position, bar.centerY(), 20f, paint)
        drawText(canvas, "中央で止める  $rhythmHits / $gameGoal  往復 ${config.pace}ms", 32f, 94f, 22f, Color.rgb(200, 214, 255))
        drawText(canvas, message, 60f, 330f, 20f, Color.WHITE)
        postInvalidateOnAnimation()
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (event.action != MotionEvent.ACTION_UP) return true
        if (cleared) {
            resetGame()
            invalidate()
            return true
        }
        when (genre) {
            "action" -> actionInput(event.x, event.y)
            "puzzle" -> puzzleInput(event.x, event.y)
            "adventure" -> adventureInput(event.x, event.y)
            "rhythm" -> rhythmInput(event.x, event.y)
        }
        invalidate()
        return true
    }

    private fun actionInput(x: Float, y: Float) {
        val dx = x - starX
        val dy = y - starY
        if (dx * dx + dy * dy > 72f * 72f) return
        taps += 1
        if (taps >= gameGoal) cleared = true else moveStar()
    }

    private fun puzzleInput(x: Float, y: Float) {
        val index = (0 until 6).firstOrNull { cardRect(it, 100f, 130f).contains(x, y) } ?: return
        if (matched[index] || faceUp[index]) return
        faceUp[index] = true
        if (firstCard < 0) {
            firstCard = index
        } else {
            if (cards[firstCard] == cards[index]) {
                matched[firstCard] = true
                matched[index] = true
                firstCard = -1
                if (matched.all { it }) cleared = true
            } else {
                faceUp[firstCard] = false
                faceUp[index] = false
                firstCard = -1
            }
        }
    }

    private fun adventureInput(x: Float, y: Float) {
        if (adventureStep >= 3 || y < 180f || y > 360f || x < 60f || x > width - 60f || abs(x - width / 2f) < 12f) return
        val side = if (x < width / 2f) 0 else 1
        adventurePath.add(adventureChoices[adventureStep * 2 + side])
        if (side.toLong() == ((gameSeed shr adventureStep) and 1L)) adventureCorrect += 1
        adventureStep += 1
        if (adventureStep >= 3) {
            adventureEnding = if (adventureCorrect >= 2) gamePrize + ${starterLiteral(TREASURE_END)} else ${starterLiteral(PORT_END)}
            cleared = true
        }
    }

    private fun rhythmInput(x: Float, y: Float) {
        if (x < 60f || x > width - 60f || y < 200f || y > 290f) return
        val (half, position) = rhythmSample()
        if (half == rhythmLastHit) return
        if (rhythmMin * gamePaceMilliseconds <= position * 100 && position * 100 <= rhythmMax * gamePaceMilliseconds) {
            rhythmLastHit = half
            rhythmHits += 1
            message = "成功！"
            if (rhythmHits >= gameGoal) cleared = true
        } else {
            message = "もう少し中央"
        }
    }

    private fun resetGame() {
        cleared = false
        taps = 0
        firstCard = -1
        randomState = gameSeed
        cards = mutableListOf("月", "月", "星", "星", "雲", "雲")
        for (index in cards.lastIndex downTo 1) {
            val other = (nextRandom() * (index + 1)).toInt()
            val value = cards[index]
            cards[index] = cards[other]
            cards[other] = value
        }
        faceUp.fill(false)
        matched.fill(false)
        adventureStep = 0
        adventureCorrect = 0
        adventureEnding = ""
        adventurePath.clear()
        rhythmHits = 0
        rhythmLastHit = -1L
        rhythmStart = SystemClock.uptimeMillis()
        message = ""
        if (genre == "action") moveStar()
    }

    private fun moveStar() {
        starX = nextRandom() * (width.coerceAtLeast(200) - 120) + 60f
        starY = nextRandom() * 360f + 120f
    }

    private fun nextRandom(): Float {
        randomState = (randomState * 1664525L + 1013904223L) and 0xffffffffL
        return randomState.toFloat() / 4294967296f
    }

    private fun rhythmSample(): Pair<Long, Long> {
        val doubled = (SystemClock.uptimeMillis() - rhythmStart) * 2
        val half = doubled / gamePaceMilliseconds
        val phase = doubled % gamePaceMilliseconds
        return half to if (half % 2 == 0L) phase else gamePaceMilliseconds - phase
    }

    private fun cardRect(index: Int, originX: Float, originY: Float): RectF {
        val column = index % 3
        val row = index / 3
        return RectF(originX + column * 190f, originY + row * 120f, originX + column * 190f + 160f, originY + row * 120f + 96f)
    }

    private fun drawText(canvas: Canvas, text: String, x: Float, y: Float, size: Float, color: Int) {
        paint.textAlign = Paint.Align.LEFT
        paint.textSize = size
        paint.color = color
        canvas.drawText(text, x, y, paint)
    }

    private fun drawCenteredText(canvas: Canvas, text: String, rect: RectF, size: Float, color: Int) {
        paint.textAlign = Paint.Align.CENTER
        paint.textSize = size
        paint.color = color
        canvas.drawText(text, rect.centerX(), rect.centerY() - (paint.ascent() + paint.descent()) / 2f, paint)
        paint.textAlign = Paint.Align.LEFT
    }
}
`;
}

function androidStarter(genre: Genre, config: StarterConfig): Record<string, string> {
  return {
    'MainActivity.kt': isWorld(genre) ? androidRoute({ title: config.title, genre, world: createWorld(genre, config) }) : androidMain(genre, config),
    'START.md': startMarkdown('Android / Kotlin標準View', genre, 'Android StudioでEmpty Views Activityを作り、`MainActivity.kt`を生成ファイルで置き換えてください。先頭のpackage名はプロジェクトの名前空間に合わせ、実機またはエミュレータでRunします。Google Play設定、課金、公開権限は含みません。', config),
  };
}

function switchMain(genre: Genre, config: StarterConfig): string {
  return String.raw`using UnityEngine;

// Local PC prototype only. No Nintendo SDK, credentials, network, or publishing path is included.
public sealed class EveGamePrototype : MonoBehaviour
{
    private enum Genre { Action, Puzzle, Adventure, Rhythm }
    private readonly Genre genre = Genre.${genre === 'action' ? 'Action' : genre === 'puzzle' ? 'Puzzle' : genre === 'adventure' ? 'Adventure' : 'Rhythm'};
    private const string Title = ${starterLiteral(config.title)};
    private const string Hero = ${starterLiteral(config.hero)};
    private const string Prize = ${starterLiteral(config.prize)};
    private const int Goal = ${config.goal};
    private const int PaceMilliseconds = ${config.pace};
    private const int StageSeed = ${config.seed};
    private const int RhythmMin = ${RHYTHM_MIN};
    private const int RhythmMax = ${RHYTHM_MAX};
    private readonly string[] adventureChoices = { ${starterChoiceLiterals(config)} };
    private readonly string[] adventureQuestions = { ${adventureQuestions} };
    private bool cleared;
    private int taps;
    private Rect starRect;
    private readonly string[] cards = { "月", "月", "星", "星", "雲", "雲" };
    private readonly bool[] faceUp = new bool[6];
    private readonly bool[] matched = new bool[6];
    private int firstCard = -1;
    private int adventureStep;
    private int adventureCorrect;
    private string adventureEnding = "";
    private readonly System.Collections.Generic.List<string> adventurePath = new System.Collections.Generic.List<string>();
    private int rhythmHits;
    private long rhythmLastHit = -1;
    private long rhythmStarted;
    private System.Random rng;

    private void Start()
    {
        ResetGame();
    }

    private static long RhythmMilliseconds()
    {
        return (long)(Time.realtimeSinceStartupAsDouble * 1000);
    }

    private void OnGUI()
    {
        GUI.skin.label.fontSize = 24;
        GUI.Label(new Rect(32, 24, 500, 44), Title);
        if (cleared)
        {
            GUI.Label(new Rect(32, 84, 600, 44), genre == Genre.Adventure ? adventureEnding : "クリア！");
            if (GUI.Button(new Rect(32, 140, 220, 54), "もう一度")) ResetGame();
            return;
        }

        switch (genre)
        {
            case Genre.Action: DrawAction(); break;
            case Genre.Puzzle: DrawPuzzle(); break;
            case Genre.Adventure: DrawAdventure(); break;
            case Genre.Rhythm: DrawRhythm(); break;
        }
    }

    private void DrawAction()
    {
        GUI.Label(new Rect(32, 84, 700, 44), Hero + " が " + Prize + " を集める  " + taps + " / " + Goal);
        if (GUI.Button(starRect, "★")) TapStar();
    }

    private void TapStar()
    {
        taps++;
        if (taps >= Goal) cleared = true; else MoveStar();
    }

    private void DrawPuzzle()
    {
        GUI.Label(new Rect(32, 84, 700, 44), Hero + " と " + Prize + " のペア探し");
        for (var index = 0; index < 6; index++)
        {
            var rect = CardRect(index);
            var visible = faceUp[index] || matched[index];
            if (GUI.Button(rect, visible ? cards[index] : "？")) ChooseCard(index);
        }
    }

    private void DrawAdventure()
    {
        GUI.Label(new Rect(32, 84, 700, 44), Hero + " の道  " + adventureStep + " / 3");
        GUI.Label(new Rect(32, 132, 700, 44), adventureQuestions[adventureStep]);
        var offset = adventureStep * 2;
        for (var side = 0; side < 2; side++)
        {
            var choice = adventureChoices[offset + side];
            if (GUI.Button(new Rect(side == 0 ? 70 : 430, 190, 300, 150), choice)) ChooseAdventure(side);
        }
        GUI.Label(new Rect(32, 360, 700, 44), "選択: " + string.Join(" → ", adventurePath));
    }

    private void DrawRhythm()
    {
        GUI.Label(new Rect(32, 84, 700, 44), "中央で止める  " + rhythmHits + " / " + Goal + "  往復 " + PaceMilliseconds + "ms");
        GUI.Box(new Rect(70, 220, 660, 42), "");
        GUI.Box(new Rect(70 + 660 * RhythmMin / 100f, 220, 660 * (RhythmMax - RhythmMin) / 100f, 42), "");
        var now = RhythmMilliseconds();
        var rhythmX = RhythmPosition(now, out _) / (float)PaceMilliseconds;
        GUI.Box(new Rect(70 + 660 * rhythmX - 15, 226, 30, 30), "●");
        if (GUI.Button(new Rect(240, 300, 320, 54), "中央で止める")) StopRhythm(now);
    }

    private long RhythmPosition(long now, out long half)
    {
        var doubled = (now - rhythmStarted) * 2;
        half = doubled / PaceMilliseconds;
        var phase = doubled % PaceMilliseconds;
        return half % 2 == 0 ? phase : PaceMilliseconds - phase;
    }

    private void StopRhythm(long now)
    {
        if (cleared) return;
        var position = RhythmPosition(now, out var half);
        if (half == rhythmLastHit) return;
        if (RhythmMin * PaceMilliseconds <= position * 100 && position * 100 <= RhythmMax * PaceMilliseconds)
        {
            rhythmLastHit = half;
            rhythmHits++;
            if (rhythmHits >= Goal) cleared = true;
        }
    }

    private void ChooseCard(int index)
    {
        if (matched[index] || faceUp[index]) return;
        faceUp[index] = true;
        if (firstCard < 0)
        {
            firstCard = index;
            return;
        }
        if (cards[firstCard] == cards[index])
        {
            matched[firstCard] = true;
            matched[index] = true;
            firstCard = -1;
            var allMatched = true;
            foreach (var value in matched) allMatched &= value;
            if (allMatched) cleared = true;
        }
        else
        {
            faceUp[firstCard] = false;
            faceUp[index] = false;
            firstCard = -1;
        }
    }

    private void ChooseAdventure(int side)
    {
        if (cleared || adventureStep >= adventureQuestions.Length || side < 0 || side > 1) return;
        adventurePath.Add(adventureChoices[adventureStep * 2 + side]);
        if (side == ((StageSeed >> adventureStep) & 1)) adventureCorrect++;
        adventureStep++;
        if (adventureStep >= 3)
        {
            adventureEnding = adventureCorrect >= 2 ? Prize + ${starterLiteral(TREASURE_END)} : ${starterLiteral(PORT_END)};
            cleared = true;
        }
    }

    private void ResetGame()
    {
        cleared = false;
        taps = 0;
        firstCard = -1;
        adventureStep = 0;
        adventureCorrect = 0;
        adventureEnding = "";
        adventurePath.Clear();
        rhythmHits = 0;
        rhythmLastHit = -1;
        rhythmStarted = RhythmMilliseconds();
        rng = new System.Random(StageSeed);
        for (var index = 0; index < 6; index++)
        {
            faceUp[index] = false;
            matched[index] = false;
        }
        for (var index = cards.Length - 1; index > 0; index--)
        {
            var other = rng.Next(0, index + 1);
            var value = cards[index];
            cards[index] = cards[other];
            cards[other] = value;
        }
        MoveStar();
    }

    private void MoveStar()
    {
        starRect = new Rect(rng.Next(90, 681), rng.Next(150, 501), 72, 72);
    }

    private static Rect CardRect(int index)
    {
        return new Rect(100 + (index % 3) * 190, 150 + (index / 3) * 120, 160, 96);
    }
}
`;
}

function switchStarter(genre: Genre, config: StarterConfig): Record<string, string> {
  return {
    'EveGamePrototype.cs': isWorld(genre) ? switchRoute({ title: config.title, genre, world: createWorld(genre, config) }) : switchMain(genre, config),
    'START.md': startMarkdown('Nintendo Switch / Unity PC prototype', genre, 'Unityで3Dまたは2Dの空のプロジェクトを作り、`EveGamePrototype.cs`をAssetsに置いて空のGameObjectへ追加し、PC Play Modeで試してください。Nintendo Switch SDK・機密資料・アクセス申請・公開処理は含みません。', config),
  };
}

export function gameStarter(
  target: Target,
  genre: Genre,
  spec?: GameStarterSpec,
): Record<string, string> {
  assertGenre(genre);
  const config = normalizeStarterSpec(spec);
  switch (target) {
    case 'steam': return steamStarter(genre, config);
    case 'roblox': return robloxStarter(genre, config);
    case 'youtube': return {};
    case 'ios': return iosStarter(genre, config);
    case 'android': return androidStarter(genre, config);
    case 'switch': return switchStarter(genre, config);
    default: throw new Error('unsupported_target');
  }
}
