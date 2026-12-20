import Foundation

/// Offline counterpart to lib/noah-wish-instant.ts. Results are held only by the open view.
struct InstantExample {
    let text: String
    let automatic: Bool

    init(_ text: String, _ automatic: Bool) {
        self.text = text
        self.automatic = automatic
    }

    static let catalog: [String: InstantExample] = [
        "pick": .init("カレーかラーメンかどっち", false),
        "list": .init("洗濯、買い物、メールの返事", false),
        "split": .init("1万2千円を4人で", false),
        "days": .init("クリスマスまであと何日", true),
        "menu": .init("3日分の献立", true),
        "snack": .init("甘いもの食べたい", true),
        "letter": .init("田中さんに飲み会を断る", false),
        "breath": .init("落ち着きたい", true),
        "pack": .init("2泊3日の温泉旅行", true),
        "cards": .init("apple りんご、river 川", false),
        "clean": .init("掃除したい", true),
        "timer": .init("3分", false),
    ]
}

struct InstantCard: Equatable {
    let front: String
    let back: String
}

enum InstantBlock: Equatable {
    case headline(String, String)
    case note(String)
    case rows(String, [String], check: Bool = false)
    case draft(String, String)
    case cards([InstantCard])
    case clock(Int, breathing: Bool = false)

    var plainText: String {
        switch self {
        case let .headline(value, detail): return "\(value)（\(detail)）"
        case let .note(value): return value
        case let .rows(title, items, _):
            return ([title] + items.map { "・" + $0 }).joined(separator: "\n")
        case let .draft(title, value): return "【\(title)】\n\(value)"
        case let .cards(cards): return cards.map { "\($0.front) = \($0.back)" }.joined(separator: "\n")
        case .clock: return ""
        }
    }
}

enum InstantResult: Equatable {
    case ask(String)
    case answer([InstantBlock])
}

extension String {
    var instantTrimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }

    func instantMatch(_ pattern: String) -> Bool {
        range(of: pattern, options: .regularExpression) != nil
    }

    func instantReplace(_ pattern: String, _ replacement: String = "") -> String {
        replacingOccurrences(of: pattern, with: replacement, options: .regularExpression)
    }

    func instantGroups(_ pattern: String) -> [String]? {
        guard let regex = try? NSRegularExpression(pattern: pattern),
              let match = regex.firstMatch(in: self, range: NSRange(startIndex..., in: self)) else { return nil }
        return (0..<match.numberOfRanges).map { index in
            guard let range = Range(match.range(at: index), in: self) else { return "" }
            return String(self[range])
        }
    }

    func instantParts(_ pattern: String) -> [String] {
        instantReplace(pattern, "\n").components(separatedBy: .newlines)
            .map(\.instantTrimmed).filter { !$0.isEmpty }
    }

    /// Accept mixed Japanese digits, separators and units such as 1万2千 and 1.2万.
    func instantNumber(_ suffix: String) -> Double? {
        let pattern = #"([−+-]?[0-9.,〇零一二三四五六七八九十百千万億]+)\s*(?:"# + suffix + ")"
        guard let raw = instantGroups(pattern)?[1], raw.count <= 32 else { return nil }
        let units: [Character: Double] = ["千": 1000, "百": 100, "十": 10]
        let kanji: [Character: Int] = ["〇": 0, "零": 0, "一": 1, "二": 2, "三": 3, "四": 4,
                                      "五": 5, "六": 6, "七": 7, "八": 8, "九": 9]
        var digits = ""
        var section = 0.0
        var total = 0.0
        var previous = Double.infinity
        var previousGroup = Double.infinity
        for c in raw where c != "," {
            if let digit = kanji[c] ?? c.wholeNumberValue, digit < 10 {
                digits += String(digit)
            } else if c == "." {
                digits += "."
            } else if let unit = units[c] {
                guard unit < previous, let n = Double(digits.isEmpty ? "1" : digits) else { return nil }
                section += n * unit
                previous = unit
                digits = ""
            } else if c == "万" || c == "億" {
                let group = c == "億" ? 100_000_000.0 : 10_000.0
                guard previousGroup > group, let n = Double(digits.isEmpty ? "0" : digits),
                      n + section > 0 else { return nil }
                total += (n + section) * group
                previousGroup = group
                section = 0
                digits = ""
                previous = .infinity
            } else { return nil }
        }
        guard let end = Double(digits.isEmpty ? "0" : digits) else { return nil }
        let result = total + section + end
        return result.isFinite && result <= 1_000_000_000 ? result : nil
    }
}

struct InstantEngine {
    let now: Date
    let calendar: Calendar
    static let weekdays = ["日", "月", "火", "水", "木", "金", "土"]

    init(now: Date = Date(), timeZone: TimeZone = .current) {
        self.now = now
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        self.calendar = calendar
    }

    var month: Int { calendar.component(.month, from: now) }
    var hour: Int { calendar.component(.hour, from: now) }
    var weekday: Int { calendar.component(.weekday, from: now) - 1 }
    var year: Int { calendar.component(.year, from: now) }
    var dayKey: String { String(format: "%04d-%02d-%02d", year, month, calendar.component(.day, from: now)) }

    func dateLabel(_ date: Date) -> String {
        let day = Self.weekdays[calendar.component(.weekday, from: date) - 1]
        return "\(calendar.component(.month, from: date))月\(calendar.component(.day, from: date))日（\(day)）"
    }

    // The web app orders options using FNV-1a over Unicode scalars.
    func rank(_ key: String) -> Int {
        Int(key.unicodeScalars.reduce(UInt32(0x811c9dc5)) { ($0 ^ $1.value) &* 0x01000193 })
    }

    func run(_ id: String, _ input: String) -> InstantResult {
        guard input.utf16.count <= 2000 else { return .ask("2,000文字以内にまとめてください。") }
        let text = input.precomposedStringWithCompatibilityMapping.instantTrimmed
        switch id {
        case "pick": return pick(text)
        case "list": return tasks(text)
        case "split": return split(text)
        case "days": return days(text)
        case "menu": return menu(text)
        case "snack": return snack(text)
        case "letter": return letter(text)
        case "breath": return .answer([.clock(57, breathing: true)])
        case "pack": return pack(text)
        case "cards": return cards(text)
        case "clean": return clean()
        case "timer": return timer(text)
        default: return .ask("このAgentは見つかりません。")
        }
    }

    func choices(_ text: String) -> [String] {
        let ask = #"(?:で)?(?:迷って(?:いる|る|ます)?|まよって(?:いる|る|ます)?|決めて(?:ほしい|欲しい|ください)?|きめて(?:ほしい|ください)?|選んで(?:ほしい|ください)?|えらんで)[。.!！?？]*$"#
        let body = text.instantReplace(ask)
            .instantReplace(#"(?:の)?(?:どっち|どれ|どちら|なに|何)(?:が|に|を)?(?:いい|良い|よい|しよう|する|すれば|がいい)?(?:かな|だろう|と思う)?[?？]*$"#)
            .instantReplace(ask)
            .instantReplace(#"^(?:今日の|きょうの)?(?:お昼|昼ごはん|昼|夜ごはん|晩ごはん|夕飯|ごはん|ランチ|ディナー)(?:は|を)?[、,\s]*"#)
            .instantTrimmed
        var parts = body.instantParts(#"(?i)それとも|または|\bor\b|\bvs\b|[、,/・\s]+"#)
        if parts.count < 2 {
            // Protect particles inside words (とんかつ, 行かない) before splitting.
            let protected = #"とうもろこし|かきごおり|おとうさん|おかあさん|あたたかい|あったかい|やわらかい|かっこいい|むずかしい|とんかつ|からあげ|かつどん|かぼちゃ|なっとう|やきとり|かいもの|かいしゃ|かのじょ|ともだち|おとうと|いもうと|こまかい|みじかい|にぎやか|かわいい|かんたん|ちょっと|でかける|かつ丼|かき氷|おかゆ|おかし|おかず|すいか|みかん|さかな|とうふ|かばん|おかね|おなか|いなか|かぞく|かれし|ひとり|しごと|となり|とけい|ところ|おとな|いとこ|しずか|たかい|ちかい|ちかく|かるい|もっと|ずっと|きっと|やっと|ほっと|あとで|[一-龯々]か[なせれさずぬ]"#
            let source = body.instantReplace("[かと]$", "")
            var masked = Array(source.utf16)
            if let regex = try? NSRegularExpression(pattern: protected) {
                let matches = regex.matches(in: source, range: NSRange(source.startIndex..., in: source))
                for match in matches {
                    for index in match.range.location..<NSMaxRange(match.range) {
                        masked[index] = 0
                    }
                }
            }
            for kana in "かと".utf16 {
                let cuts = masked.indices.filter { $0 > 0 && $0 + 1 < masked.count && masked[$0] == kana }
                guard !cuts.isEmpty else { continue }
                var start = 0
                let original = Array(source.utf16)
                parts = (cuts + [original.count]).map { end in
                    defer { start = end + 1 }
                    return String(decoding: original[start..<end], as: UTF16.self)
                }
                break
            }
        }
        var seen = Set<String>()
        return Array(parts.filter {
            $0 != "か" && $0 != "と" && !$0.isEmpty && $0.count <= 30 && seen.insert($0).inserted
        }.prefix(6))
    }

    private func pick(_ text: String) -> InstantResult {
        let values = choices(text)
        guard values.count >= 2 else { return .ask("迷っている候補を2〜6個、読点で区切ってください。") }
        let sorted = values.sorted { $0.utf16.lexicographicallyPrecedes($1.utf16) }
        let key = dayKey + ":" + sorted.joined(separator: "|")
        return .answer([
            .headline(values[rank(key) % values.count], dateLabel(now) + "の答え"),
            .note("候補は" + values.joined(separator: "・") + "。同じ日に同じ並びで聞くと、同じ答えになります。")
        ])
    }

    private func tasks(_ text: String) -> InstantResult {
        let lead = #"(?i)^(?:(?:今日|きょう|明日|あした|今週|週末|今から|これから)(?:の|は|に)?)?(?:やる事|やること|やらなきゃいけない事|やらなきゃいけないこと|タスク|todo|用事|予定)(?:は|が|:|：)?[、,\s]*"#
        let body = text.instantReplace(lead).instantReplace(#"(?i)(?:を)?(?:やる事|やること|todo|タスク|リスト|一覧)(?:に|を)?(?:して|まとめて|整理して|書き出して|作って)?(?:ください|ほしい|欲しい)?[。.]?$"#)
        var items = body.instantParts(#"[。\n、,]|それから|そして|それと|あとは|(?<=て)から(?=[^、。])"#)
        if items.count < 2 && text.instantMatch(lead) {
            items = body.instantParts("と(?=[^ぁ-ゖ])|(?<=[^ぁ-ゖ])と")
        }
        var seen = Set<String>()
        let cleaned = items.map {
            $0.instantReplace(#"^(?:あとは|あと|えっと|えーと|まず|次に|最後に|それから|そして|それと)[、,\s]*"#)
                .instantReplace("(?:を)?(?:しないと|しなきゃ|しなくちゃ|しなければ|しなくては)(?:いけない|ならない|だめ)?$")
                .instantReplace("(?<=[るうくすつぬむぶぐ])(?:こと|事)$")
                .instantReplace("して$", "する").instantTrimmed
        }.filter { !$0.isEmpty && seen.insert($0).inserted }
        guard (2...20).contains(cleaned.count), cleaned.allSatisfy({ $0.count <= 60 }) else {
            return .ask("やることを2〜20個、読点か改行で区切ってください。1つ60文字までです。")
        }
        return .answer([.rows("やること", cleaned, check: true)])
    }

    private func split(_ text: String) -> InstantResult {
        guard let amount = text.instantNumber("円|えん"), amount.rounded() == amount, (1.0...100_000_000.0).contains(amount) else {
            return .ask("合計はいくらですか？ 1円から1億円までの整数で入力してください。")
        }
        guard let number = text.instantNumber("人|名|にん"), number.rounded() == number, (2.0...1000.0).contains(number) else {
            return .ask("何人で分けますか？ 2〜1,000人で入力してください。")
        }
        let total = Int(amount), people = Int(number)
        let exact = total / people, remainder = total % people
        let rounded = ((total + people * 100 - 1) / (people * 100)) * 100
        func yen(_ value: Int) -> String { value.formatted(.number.locale(Locale(identifier: "ja_JP"))) + "円" }
        let heading = InstantBlock.headline("1人 " + yen(remainder == 0 ? exact : rounded), "\(yen(total)) ÷ \(people)人")
        if rounded * people == total { return .answer([heading, .note("ぴったり割れます。")]) }
        let precise = remainder == 0 ? "全員 \(yen(exact)) ずつ" : "1人が \(yen(exact + remainder))、残りの\(people - 1)人が \(yen(exact)) ずつ"
        return .answer([
            heading, .rows("2つの分け方", [
                "100円単位で1人 \(yen(rounded))。\(yen(rounded * people - total)) 余ります。",
                "ぴったりなら、\(precise)。"
            ])
        ])
    }
}
