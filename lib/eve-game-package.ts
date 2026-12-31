import { stages, type GameSpec } from './eve-game-engine.ts';
import { destinations, projectPlan } from './eve-game-project.ts';
import { gameStarter } from './eve-game-starters.ts';
import { previewGame } from './eve-game-preview.ts';

type Project = ReturnType<typeof projectPlan>;

// ZIP (store). All names are application constants, never input paths.
export function projectZip(files: Record<string, string>) {
  const encode = new TextEncoder();
  const parts: Uint8Array<ArrayBuffer>[] = [], directory: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0, size = 0;
  for (const [path, text] of Object.entries(files)) {
    const file = encode.encode(text), name = encode.encode(path);
    let crc = -1;
    for (const x of file) {
      crc ^= x;
      for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    const header = new Uint8Array(30 + name.length);
    const h = new DataView(header.buffer);
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 2048, true);
    h.setUint16(12, 33, true); h.setUint32(14, ~crc, true); h.setUint32(18, file.length, true);
    h.setUint32(22, file.length, true); h.setUint16(26, name.length, true); header.set(name, 30);
    const entry = new Uint8Array(46 + name.length);
    const e = new DataView(entry.buffer);
    e.setUint32(0, 0x02014b50, true); e.setUint16(4, 20, true); entry.set(header.subarray(4, 30), 6);
    e.setUint32(42, offset, true); entry.set(name, 46);
    parts.push(header, file); directory.push(entry); size += entry.length; offset += header.length + file.length;
  }
  const end = new Uint8Array(22);
  const v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true); v.setUint16(8, directory.length, true); v.setUint16(10, directory.length, true);
  v.setUint32(12, size, true); v.setUint32(16, offset, true);
  return new Blob([...parts, ...directory, end], { type: 'application/zip' });
}

export function canWrap(p: Project) {
  return p.webPort && p.source === 'Web' && (p.target === 'android' || p.target === 'ios');
}

// Write a copy for the owner. Imported markup is never injected into Eve or the preview.
function mobilePort(p: Project, html: string) {
  const files: Record<string, string> = {};
  if (p.target === 'ios') {
    files['port/index.html'] = html;
    files['port/ContentView.swift'] = `import SwiftUI
import WebKit

struct ContentView: UIViewRepresentable {
    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        let game = WKWebView(frame: .zero, configuration: config)
        if let url = Bundle.main.url(forResource: "index", withExtension: "html") {
            game.loadFileURL(url, allowingReadAccessTo: url)
        }
        return game
    }

    func updateUIView(_ webView: WKWebView, context: Context) {}
}
`;
    files['port/START.md'] = 'XcodeでiOS App（SwiftUI）を作成。ContentView.swiftをこのファイルに置き換え、index.htmlをターゲットのCopy Bundle Resourcesに追加します。';
  } else {
    files['port/app/src/main/assets/index.html'] = html;
    files['port/MainActivity.kt'] = `package com.example.game

import android.app.Activity
import android.os.Bundle
import android.webkit.WebView
import android.webkit.WebViewClient

class MainActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val view = WebView(this)
        view.settings.javaScriptEnabled = true
        view.settings.allowFileAccess = false
        view.settings.allowContentAccess = false
        view.settings.blockNetworkLoads = true
        view.webViewClient = WebViewClient()
        setContentView(view)
        view.loadUrl("file:///android_asset/index.html")
    }
}
`;
    files['port/START.md'] = 'Android StudioのEmpty Views Activity（Kotlin）で新規作成し、app以下を同じ位置にコピー。MainActivity.ktのpackageを自分の名前空間に合わせて置き換えます。INTERNET権限は不要です。';
  }
  files['port/START.md'] += '\nHTMLだけで動く自作ゲーム用です。外部ファイルは含みません。入力元を実行していません。コードと通信先を確認してから、シミュレータで検証してください。';
  return files;
}

export function projectFiles(p: Project, ownedHtml?: string, spec?: GameSpec) {
  const d = destinations[p.target], preview = previewGame(p.genre, spec);
  const details = spec ? {
    ...p, title: spec.title, spec,
    models: spec.models.map((model,i) => ({name:stages[i],model})),
    summary: [spec.title, d.name, p.engine + ' / ' + p.language, ...p.steps,
      ...spec.models.map((m,i) => stages[i] + ' / ' + m), 'ブラウザ版の自動テスト通過。実機・SDK・ストア審査は未確認。'].join('\n'),
  } : p;
  const files: Record<string, string> = {
    'eve-game.json': JSON.stringify(details, null, 2),
    'README.md': ['# ' + d.name + ' / Eve', details.summary, '## 配信前の確認', d.release, d.url,
      '## 試す', spec ? 'game.htmlで試遊できます。PCでのビルド結果は同梱時のみpc-build.jsonに記録します。' : 'preview.htmlは操作見本です。移植元の実行やネイティブ版の実機確認は行っていません。',
      p.source ? 'portフォルダがあれば、元の単一HTMLを入れた移植用コードです。starterは独立した見本で、元のゲームの変換結果を含みません。' : 'starterに開発用コードがあります。',
    ].join('\n\n'),
    'preview.html': preview,
  };
  if (spec) {
    files['playtest.json'] = JSON.stringify({ version:1, runtime:'browser', checks:['start','input',spec.test,'win','replay'], nativeBuild:'unverified' }, null, 2);
    files['game.html'] = preview;
  }
  const code: Record<string, string> = p.target === 'youtube'
    ? { 'index.html': preview, 'START.md': 'index.htmlをローカルで開けます。参加枠を確認後、公式のPlayables SDKを組み込み、起動・保存・音声・停止イベントと掲載条件を確認してください。SDK未接続の試作です。' }
    : gameStarter(p.target, p.genre, spec);
  for (const [path, text] of Object.entries(code)) files['starter/' + path] = text;
  if (canWrap(p) && ownedHtml) Object.assign(files, mobilePort(p, ownedHtml));
  return files;
}
