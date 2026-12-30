// Owner-only ledger. Never posts payments or grants entitlements.
import { DatabaseSync } from "node:sqlite";
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
  createHash,
} from "node:crypto";
import { createServer } from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { execFile } from "node:child_process";

function check(ok, message) {
  if (!ok) throw new RangeError(message);
}
function field(s) {
  check(
    typeof s === "string" &&
      /^[^\p{C}\p{Zl}\p{Zp}]{1,100}$/u.test(s) &&
      s.trim(),
    "入力内容を確認してください。",
  );
  return s.trim();
}
function cents(s) {
  check(
    typeof s === "string" && /^\d{1,8}(\.\d{1,2})?$/.test(s) && Number(s) > 0,
    "金額は正のドル額で小数第2位までです。",
  );
  return Math.round(Number(s) * 100);
}
function key(password, salt) {
  check(
    typeof password === "string" && password.length >= 12,
    "保存用の合言葉は12文字以上です。",
  );
  return scryptSync(password, salt, 32);
}
function seal(data, password) {
  const salt = randomBytes(16),
    iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(password, salt), iv);
  return Buffer.concat([
    salt,
    iv,
    cipher.update(JSON.stringify(data)),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
}
function unlock(b, password) {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key(password, b.slice(0, 16)),
    b.slice(16, 28),
  );
  decipher.setAuthTag(b.slice(-16));
  try {
    return JSON.parse(
      Buffer.concat([
        decipher.update(b.slice(28, -16)),
        decipher.final(),
      ]).toString(),
    );
  } catch {
    throw new RangeError("合言葉または保存データを確認してください。");
  }
}
export function ledger(path) {
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS bank(id INTEGER PRIMARY KEY CHECK(id=1),suffix TEXT,secret BLOB);
 CREATE TABLE IF NOT EXISTS invoices(ref TEXT PRIMARY KEY,customer TEXT,item TEXT,amount INTEGER,issued TEXT,trace TEXT UNIQUE,checked TEXT,canceled TEXT);`);
  function run(action, p = {}) {
    const bank = db.prepare("SELECT * FROM bank").get();
    const now = new Date().toISOString();
    if (action === "list")
      return {
        suffix: bank?.suffix,
        rows: db
          .prepare(
            "SELECT ref,customer,item,amount,issued,checked,canceled FROM invoices ORDER BY rowid DESC",
          )
          .all(),
      };
    if (action === "setup") {
      check(!bank, "すでに登録済みです。");
      const routing = field(p.routing),
        account = field(p.account),
        name = field(p.name);
      check(
        /^\d{9}$/.test(routing) &&
          Number(routing) > 0 &&
          [...routing].reduce(
            (n, d, i) => n + Number(d) * [3, 7, 1][i % 3],
            0,
          ) %
            10 ===
            0,
        "ACH用のルーティング番号を確認してください。",
      );
      check(
        /^\d{5,17}$/.test(account) &&
          account === p.repeat &&
          Number(account) > 0,
        "口座番号を2回同じ内容で入力してください。",
      );
      check(
        p.password === p.confirm && p.verified === true,
        "合言葉の一致と口座の確認が必要です。",
      );
      db.prepare("INSERT INTO bank VALUES(1,?,?)").run(
        account.slice(-4),
        seal({ routing, account, name }, p.password),
      );
      return {};
    }
    check(bank, "口座を登録してください。");
    if (action === "issue") {
      const ref = field(p.request);
      check(/^AV[A-F0-9]{12}$/.test(ref), "発行番号を確認してください。");
      const prior = db.prepare("SELECT * FROM invoices WHERE ref=?").get(ref);
      if (prior) {
        check(
          prior.customer === field(p.customer) &&
            prior.item === field(p.item) &&
            prior.amount === cents(p.amount),
          "請求履歴を確認し、開き直してください。",
        );
        return { ref };
      }
      db.prepare(
        "INSERT INTO invoices(ref,customer,item,amount,issued) VALUES(?,?,?,?,?)",
      ).run(ref, field(p.customer), field(p.item), cents(p.amount), now);
      return { ref };
    }
    const row = db
      .prepare("SELECT * FROM invoices WHERE ref=?")
      .get(field(p.ref));
    check(row && !row.checked && !row.canceled, "この請求は処理できません。");
    if (action === "instructions") {
      const b = unlock(bank.secret, p.password);
      return {
        text: [
          "avokado   /   Invoice " + row.ref,
          "Issued (UTC): " + row.issued.slice(0, 10),
          "Bill to: " + row.customer,
          "Description: " + row.item,
          "Amount due: USD " + (row.amount / 100).toFixed(2),
          "",
          "US domestic ACH credit only (no wires)",
          "Bank: U.S. Bank",
          "Beneficiary: " + b.name,
          "Account type: Checking",
          "ABA routing (ACH): " + b.routing,
          "Account number: " + b.account,
          "Payment memo: " + row.ref,
          "Please include the invoice reference in the payment memo.",
        ].join("\n"),
      };
    }
    if (action === "cancel") {
      check(
        db
          .prepare(
            "UPDATE invoices SET canceled=? WHERE ref=? AND checked IS NULL AND canceled IS NULL",
          )
          .run(now, row.ref).changes === 1,
        "処理済みです。",
      );
      return {};
    }
    check(
      action === "match" &&
        p.posted === true &&
        p.memo === row.ref &&
        cents(p.amount) === row.amount,
      "着金済みの金額と振込メモを確認してください。",
    );
    const trace = field(p.trace).toUpperCase().replace(/[ -]/g, "");
    check(/^[A-Z0-9]{6,64}$/.test(trace), "銀行の取引番号を確認してください。");
    const hash = createHash("sha256").update(trace).digest("hex");
    check(
      db
        .prepare(
          "UPDATE OR IGNORE invoices SET trace=?,checked=? WHERE ref=? AND checked IS NULL AND canceled IS NULL",
        )
        .run(hash, now, row.ref).changes === 1,
      "照合済みの取引または請求です。",
    );
    return {};
  }
  return { run, close: () => db.close() };
}
export function serve(book) {
  const token = randomBytes(32).toString("hex");
  const page = readFileSync(new URL("./wallet-direct.html", import.meta.url));
  const server = createServer(async (req, res) => {
    const origin = "http://127.0.0.1:" + server.address().port;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; connect-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'",
    );
    if (req.headers.host !== origin.slice(7) || req.url !== "/")
      return res.writeHead(403).end();
    if (req.method === "GET")
      return res
        .writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
        .end(page);
    if (
      req.method !== "POST" ||
      req.headers.origin !== origin ||
      req.headers.authorization !== "Bearer " + token
    )
      return res.writeHead(403).end();
    res.setHeader("Content-Type", "application/json");
    try {
      let body = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        body += chunk;
        check(body.length <= 8192, "入力が長すぎます。");
      }
      const { action, data } = JSON.parse(body);
      res.end(JSON.stringify(book.run(action, data)));
    } catch (e) {
      res.writeHead(400).end(
        JSON.stringify({
          error: e instanceof RangeError ? e.message : "処理できませんでした。",
        }),
      );
    }
  });
  return { server, token };
}
if (import.meta.main) {
  process.umask(0o077);
  const dir = join(
    homedir(),
    "Library",
    "Application Support",
    "avokado-direct",
  );
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const { server, token } = serve(ledger(join(dir, "sales.sqlite")));
  server.listen(0, "127.0.0.1", () => {
    console.log("avokado 直接振込 ｜ 終了は Control + C");
    execFile(
      "/usr/bin/open",
      [
        "-a",
        "Google Chrome",
        "http://127.0.0.1:" + server.address().port + "/#" + token,
      ],
      (err) => {
        if (err) {
          console.error("Chromeを開けませんでした。");
          server.close();
        }
      },
    );
  });
}
