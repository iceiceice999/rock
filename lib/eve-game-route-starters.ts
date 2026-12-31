import type { World } from './eve-game-world.ts';

type RouteStarter = { title: string; genre: string; world: World };
const literal = (value: string) => JSON.stringify(value);
const stringList = (values: string[], quote = literal) => values.map(quote).join(', ');
const numbers = (values: number[]) => values.join(', ');

export function steamRoute({ title, genre, world }: RouteStarter): string {
  const nodes = world.nodes.map(node =>
    `    { "text": ${literal(node.text)}, "art": ${literal(node.art)}, "actions": [${stringList(node.actions)}], "next": [${numbers(node.next)}], "win": ${node.win} },`
  ).join('\n');
  return `extends Node2D

const GENRE := ${literal(genre)}
const NODES := [
${nodes}
]
var world_index := 0
var bookmark := -1
var world_buttons: Array[Button] = []
var save_button := Button.new()
var restore_button := Button.new()
var heading := Label.new()
var art_label := Label.new()

func _ready() -> void:
    var backdrop := ColorRect.new()
    backdrop.color = Color("10172a")
    backdrop.size = Vector2(960, 540)
    add_child(backdrop)
    var panel := VBoxContainer.new()
    panel.position = Vector2(34, 22)
    panel.custom_minimum_size.x = 892
    panel.add_theme_constant_override("separation", 8)
    add_child(panel)
    var caption := Label.new()
    caption.text = ${literal(title)}
    caption.add_theme_font_size_override("font_size", 26)
    panel.add_child(caption)
    heading.add_theme_font_size_override("font_size", 22)
    heading.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    panel.add_child(heading)
    art_label.custom_minimum_size.y = 102
    art_label.add_theme_font_size_override("font_size", 19)
    art_label.modulate = Color("ffd166")
    panel.add_child(art_label)
    var options := VBoxContainer.new()
    options.add_theme_constant_override("separation", 4)
    panel.add_child(options)
    for side in range(5):
        var button := Button.new()
        button.custom_minimum_size.y = 40
        button.add_theme_font_size_override("font_size", 20)
        button.pressed.connect(choose_world.bind(side))
        options.add_child(button)
        world_buttons.append(button)
    var tools := HBoxContainer.new()
    panel.add_child(tools)
    save_button.text = "しおりを挟む"
    restore_button.text = "しおりから再開"
    for button in [save_button, restore_button]:
        button.custom_minimum_size = Vector2(176, 40)
        tools.add_child(button)
    save_button.pressed.connect(save_world)
    restore_button.pressed.connect(restore_world)
    refresh()

func choose_world(side: int) -> void:
    var item: Dictionary = NODES[world_index]
    if side < 0 or side >= item["next"].size():
        return
    world_index = item["next"][side]
    refresh()

func save_world() -> void:
    if not NODES[world_index]["win"]:
        bookmark = world_index
        refresh()

func restore_world() -> void:
    if bookmark >= 0 and not NODES[world_index]["win"]:
        world_index = bookmark
        refresh()

func refresh() -> void:
    var item: Dictionary = NODES[world_index]
    heading.text = item["text"]
    art_label.text = item["art"]
    for side in range(world_buttons.size()):
        var button := world_buttons[side]
        button.visible = side < item["actions"].size()
        if button.visible:
            button.text = item["actions"][side]
    save_button.visible = not item["win"]
    save_button.text = "しおりを更新" if bookmark >= 0 else "しおりを挟む"
    restore_button.visible = not item["win"]
    restore_button.disabled = bookmark < 0
`;
}

export function robloxRoute({ title, world }: RouteStarter): string {
  const nodes = world.nodes.map(node =>
    `    {text=${literal(node.text)}, art=${literal(node.art)}, actions={${stringList(node.actions)}}, next={${numbers(node.next)}}, win=${node.win}},`
  ).join('\n');
  return `local NODES = {
${nodes}
}
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local old = playerGui:FindFirstChild("EveGameStarter")
if old then old:Destroy() end

local gui = Instance.new("ScreenGui")
gui.Name = "EveGameStarter"
gui.ResetOnSpawn = false
gui.Parent = playerGui

local panel = Instance.new("Frame")
panel.Position = UDim2.fromScale(0.07, 0.05)
panel.Size = UDim2.fromScale(0.86, 0.9)
panel.BackgroundColor3 = Color3.fromRGB(16, 23, 42)
panel.Parent = gui

local function label(text, y, height)
    local item = Instance.new("TextLabel")
    item.Text = text
    item.Position = UDim2.fromScale(0.04, y)
    item.Size = UDim2.fromScale(0.92, height)
    item.BackgroundTransparency = 1
    item.TextColor3 = Color3.fromRGB(244, 247, 255)
    item.TextScaled = true
    item.TextWrapped = true
    item.Font = Enum.Font.Gotham
    item.Parent = panel
    return item
end

local function button(text, x, y, width)
    local item = Instance.new("TextButton")
    item.Text = text
    item.Position = UDim2.fromScale(x, y)
    item.Size = UDim2.fromScale(width, 0.076)
    item.BackgroundColor3 = Color3.fromRGB(52, 70, 110)
    item.TextColor3 = Color3.fromRGB(255, 255, 255)
    item.TextScaled = true
    item.Font = Enum.Font.GothamBold
    item.Parent = panel
    return item
end

label(${literal(title)}, 0.025, 0.08)
local heading = label("", 0.11, 0.105)
local art = label("", 0.22, 0.24)
art.TextColor3 = Color3.fromRGB(255, 209, 102)
art.Font = Enum.Font.Code

local worldIndex = 0
local bookmark = nil
local buttons = {}
local save = button("しおりを挟む", 0.04, 0.91, 0.43)
local restore = button("しおりから再開", 0.53, 0.91, 0.43)

local function refresh()
    local node = NODES[worldIndex + 1]
    heading.Text = node.text
    art.Text = node.art
    for index, item in ipairs(buttons) do
        item.Visible = node.actions[index] ~= nil
        item.Text = node.actions[index] or ""
    end
    save.Visible = not node.win
    save.Text = if bookmark ~= nil then "しおりを更新" else "しおりを挟む"
    restore.Visible = not node.win and bookmark ~= nil
end

for index = 1, 5 do
    local item = button("", 0.04, 0.47 + (index - 1) * 0.086, 0.92)
    buttons[index] = item
    item.Activated:Connect(function()
        local destination = NODES[worldIndex + 1].next[index]
        if destination == nil then return end
        worldIndex = destination
        refresh()
    end)
end

save.Activated:Connect(function()
    if NODES[worldIndex + 1].win then return end
    bookmark = worldIndex
    refresh()
end)
restore.Activated:Connect(function()
    if NODES[worldIndex + 1].win or bookmark == nil then return end
    worldIndex = bookmark
    refresh()
end)
refresh()
`;
}

export function iosRoute({ title, world }: RouteStarter): string {
  const nodes = world.nodes.map(node =>
    `    WorldNode(text: ${literal(node.text)}, art: ${literal(node.art)}, actions: [${stringList(node.actions)}], next: [${numbers(node.next)}], win: ${node.win}),`
  ).join('\n');
  return `import SwiftUI
import Foundation

private let gameTitle = ${literal(title)}
private struct WorldNode {
    let text: String
    let art: String
    let actions: [String]
    let next: [Int]
    let win: Bool
}
private let worldNodes = [
${nodes}
]

@main
struct EveGameApp: App {
    var body: some Scene { WindowGroup { GameView() } }
}

struct GameView: View {
    @State private var worldIndex = 0
    @State private var bookmark: Int?
    private var node: WorldNode { worldNodes[worldIndex] }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                Text(gameTitle).font(.title2.bold())
                Text(node.text).font(.headline)
                Text(node.art)
                    .font(.system(.title3, design: .monospaced))
                    .foregroundStyle(.yellow)
                    .frame(maxWidth: .infinity, minHeight: 98)
                    .background(Color.indigo.opacity(0.3), in: RoundedRectangle(cornerRadius: 12))
                ForEach(node.actions.indices, id: \\.self) { index in
                    Button { chooseWorld(index) } label: {
                        Text(node.actions[index]).frame(maxWidth: .infinity, minHeight: 44)
                    }
                    .buttonStyle(.borderedProminent)
                }
                if !node.win {
                    HStack {
                        Button(bookmark == nil ? "しおりを挟む" : "しおりを更新") { saveWorld() }
                        Button("しおりから再開") { restoreWorld() }.disabled(bookmark == nil)
                    }
                    .buttonStyle(.bordered)
                }
            }
            .frame(maxWidth: 480, alignment: .leading)
            .padding()
            .frame(maxWidth: .infinity)
        }
        .preferredColorScheme(.dark)
    }

    private func chooseWorld(_ index: Int) {
        guard node.next.indices.contains(index) else { return }
        worldIndex = node.next[index]
    }

    private func saveWorld() {
        if !node.win { bookmark = worldIndex }
    }

    private func restoreWorld() {
        if !node.win, let bookmark { worldIndex = bookmark }
    }
}
`;
}

export function androidRoute({ title, world }: RouteStarter): string {
  const quote = (value: string) => literal(value).replaceAll('$', '\\$');
  const nodes = world.nodes.map(node =>
    `        WorldNode(${quote(node.text)}, ${quote(node.art)}, listOf(${stringList(node.actions, quote)}), intArrayOf(${numbers(node.next)}), ${node.win}),`
  ).join('\n');
  return `package com.example.evegame

import android.app.Activity
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.os.Bundle
import android.view.MotionEvent
import android.view.View

class MainActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(EveGameView(this))
    }
}

private data class WorldNode(
    val text: String, val art: String, val actions: List<String>, val next: IntArray, val win: Boolean
)

private class EveGameView(context: Context) : View(context) {
    private val title = ${quote(title)}
    private val nodes = arrayOf(
${nodes}
    )
    private var worldIndex = 0
    private var bookmark = -1
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val bodyColor = Color.rgb(244, 247, 255)
    private val gold = Color.rgb(255, 209, 102)
    private val panel = Color.rgb(40, 52, 82)
    private val accent = Color.rgb(53, 72, 122)

    private fun box(left: Float, top: Float, right: Float, bottom: Float): RectF =
        RectF(left * width, top * height, right * width, bottom * height)

    private fun actionRect(index: Int): RectF {
        val top = 0.46f + 0.085f * index
        return box(0.06f, top, 0.94f, top + 0.073f)
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val node = nodes[worldIndex]
        canvas.drawColor(Color.rgb(16, 23, 42))
        val size = minOf(width * 0.047f, height * 0.045f)
        paint.textSize = size * 1.15f
        paint.color = bodyColor
        canvas.drawText(title, width * 0.06f, height * 0.085f, paint)
        paint.textSize = size
        val limit = width * 0.88f
        if (paint.measureText(node.text) <= limit) {
            canvas.drawText(node.text, width * 0.06f, height * 0.16f, paint)
        } else {
            val middle = node.text.offsetByCodePoints(0, node.text.codePointCount(0, node.text.length) / 2)
            val first = node.text.substring(0, middle)
            val second = node.text.substring(middle)
            val widest = maxOf(paint.measureText(first), paint.measureText(second))
            paint.textSize *= minOf(1f, limit / widest)
            canvas.drawText(first, width * 0.06f, height * 0.145f, paint)
            canvas.drawText(second, width * 0.06f, height * 0.195f, paint)
        }
        val artBox = box(0.06f, 0.215f, 0.94f, 0.435f)
        paint.color = panel
        canvas.drawRoundRect(artBox, 12f, 12f, paint)
        paint.typeface = Typeface.MONOSPACE
        paint.color = gold
        paint.textSize = size
        val artLines = node.art.lines()
        for ((index, line) in artLines.withIndex()) {
            val textSize = paint.textSize
            val lineWidth = paint.measureText(line)
            if (lineWidth > limit * 0.94f) paint.textSize *= limit * 0.94f / lineWidth
            canvas.drawText(line, artBox.centerX() - paint.measureText(line) / 2, height * (0.346f + (index - (artLines.size - 1) / 2f) * 0.043f), paint)
            paint.textSize = textSize
        }
        paint.typeface = Typeface.DEFAULT
        for ((index, name) in node.actions.withIndex()) {
            drawButton(canvas, actionRect(index), name, size, accent)
        }
        if (!node.win) {
            drawButton(canvas, box(0.06f, 0.9f, 0.48f, 0.98f), if (bookmark < 0) "しおりを挟む" else "しおりを更新", size * 0.78f, panel)
            if (bookmark >= 0) drawButton(canvas, box(0.52f, 0.9f, 0.94f, 0.98f), "しおりから再開", size * 0.78f, panel)
        }
    }

    private fun drawButton(canvas: Canvas, rect: RectF, name: String, size: Float, background: Int) {
        paint.color = background
        canvas.drawRoundRect(rect, 12f, 12f, paint)
        paint.color = bodyColor
        paint.textSize = size
        canvas.drawText(name, rect.centerX() - paint.measureText(name) / 2, rect.centerY() - (paint.ascent() + paint.descent()) / 2, paint)
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (event.action != MotionEvent.ACTION_UP) return true
        val node = nodes[worldIndex]
        val index = node.next.indices.firstOrNull { actionRect(it).contains(event.x, event.y) }
        when {
            index != null -> worldIndex = node.next[index]
            !node.win && box(0.06f, 0.9f, 0.48f, 0.98f).contains(event.x, event.y) -> bookmark = worldIndex
            !node.win && bookmark >= 0 && box(0.52f, 0.9f, 0.94f, 0.98f).contains(event.x, event.y) -> worldIndex = bookmark
        }
        invalidate()
        return true
    }
}
`;
}

export function switchRoute({ title, world }: RouteStarter): string {
  const nodes = world.nodes.map(node =>
    `        new WorldNode(${literal(node.text)}, ${literal(node.art)}, new[] { ${stringList(node.actions)} }, new[] { ${numbers(node.next)} }, ${node.win}),`
  ).join('\n');
  return `using UnityEngine;

public sealed class EveGamePrototype : MonoBehaviour
{
    private sealed class WorldNode
    {
        public readonly string Text;
        public readonly string Art;
        public readonly string[] Actions;
        public readonly int[] Next;
        public readonly bool Win;

        public WorldNode(string text, string art, string[] actions, int[] next, bool win)
        {
            Text = text;
            Art = art;
            Actions = actions;
            Next = next;
            Win = win;
        }
    }

    private readonly WorldNode[] worldNodes = {
${nodes}
    };
    private int worldIndex;
    private int bookmark = -1;
    private WorldNode Node => worldNodes[worldIndex];

    private void OnGUI()
    {
        var width = Mathf.Min(Screen.width * 0.94f, 820f);
        var left = (Screen.width - width) / 2;
        var height = Screen.height;
        GUI.Box(new Rect(left, height * 0.03f, width, height * 0.94f), "");
        left += 14;
        width -= 28;
        var heading = new GUIStyle(GUI.skin.label) {
            fontSize = Mathf.Max(14, Mathf.FloorToInt(Mathf.Min(width * 0.037f, height * 0.041f))), wordWrap = true
        };
        GUI.Label(new Rect(left, height * 0.065f, width, height * 0.06f), ${literal(title)}, heading);
        GUI.Label(new Rect(left, height * 0.13f, width, height * 0.13f), Node.Text, heading);
        var art = new GUIStyle(heading) { alignment = TextAnchor.MiddleCenter };
        art.normal.textColor = new Color(1f, 0.82f, 0.4f);
        GUI.Box(new Rect(left, height * 0.265f, width, height * 0.19f), Node.Art, art);
        var actionStyle = new GUIStyle(GUI.skin.button) { fontSize = heading.fontSize };
        for (var index = 0; index < Node.Actions.Length; index++)
        {
            var rect = new Rect(left, height * (0.48f + index * 0.079f), width, height * 0.069f);
            if (GUI.Button(rect, Node.Actions[index], actionStyle))
            {
                ChooseWorld(index);
                return;
            }
        }
        if (!Node.Win)
        {
            var save = new Rect(left, height * 0.89f, width * 0.48f, height * 0.06f);
            var restore = new Rect(left + width * 0.52f, save.y, save.width, save.height);
            if (GUI.Button(save, bookmark < 0 ? "しおりを挟む" : "しおりを更新")) SaveWorld();
            if (bookmark >= 0 && GUI.Button(restore, "しおりから再開")) RestoreWorld();
        }
    }

    private void ChooseWorld(int index)
    {
        if (index >= 0 && index < Node.Next.Length) worldIndex = Node.Next[index];
    }

    private void SaveWorld()
    {
        if (!Node.Win) bookmark = worldIndex;
    }

    private void RestoreWorld()
    {
        if (!Node.Win && bookmark >= 0) worldIndex = bookmark;
    }
}
`;
}
