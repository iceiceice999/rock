import Foundation

// Same local meal and snack catalog as lib/noah-wish-instant.ts.
extension InstantEngine {
    private struct Dish {
        let name: String
        let kind: String
        let minutes: Int
        let buy: [String]
        let spicy: Bool
        let months: [Int]

        init(_ name: String, _ kind: String, _ minutes: Int, _ buy: [String],
             spicy: Bool = false, months: [Int] = []) {
            self.name = name
            self.kind = kind
            self.minutes = minutes
            self.buy = buy
            self.spicy = spicy
            self.months = months
        }
    }

    private static let mains = [
        Dish("鶏の照り焼き", "meat", 20, ["鶏もも肉", "しょうゆ", "みりん"]),
        Dish("豚のしょうが焼き", "meat", 15, ["豚ロース薄切り", "しょうが", "キャベツ"]),
        Dish("鮭の塩焼き", "fish", 15, ["生鮭", "大根"]),
        Dish("オムライス", "egg", 25, ["卵", "鶏むね肉", "たまねぎ", "ケチャップ"]),
        Dish("肉じゃが", "meat", 35, ["牛こま切れ肉", "じゃがいも", "にんじん", "たまねぎ"]),
        Dish("さばの味噌煮", "fish", 25, ["さば", "しょうが", "みそ"]),
        Dish("焼きそば", "noodle", 15, ["焼きそば麺", "豚こま切れ肉", "キャベツ", "もやし"]),
        Dish("ハンバーグ", "meat", 30, ["合いびき肉", "たまねぎ", "パン粉", "卵"]),
        Dish("豆腐ハンバーグ", "egg", 25, ["豆腐", "鶏ひき肉", "長ねぎ"]),
        Dish("ぶりの照り焼き", "fish", 20, ["ぶり", "しょうゆ", "みりん"]),
        Dish("親子丼", "meat", 15, ["鶏もも肉", "卵", "たまねぎ"]),
        Dish("きのこの和風パスタ", "noodle", 20, ["スパゲッティ", "しめじ", "ベーコン"]),
        Dish("豚こまと野菜の炒め物", "meat", 15, ["豚こま切れ肉", "キャベツ", "にんじん", "もやし"]),
        Dish("鮭のムニエル", "fish", 20, ["生鮭", "バター", "レモン"]),
        Dish("ニラ玉", "egg", 10, ["卵", "にら"]),
        Dish("鶏のから揚げ", "meat", 30, ["鶏もも肉", "片栗粉", "しょうが"]),
        Dish("肉うどん", "noodle", 15, ["うどん", "牛こま切れ肉", "長ねぎ"]),
        Dish("たらのホイル焼き", "fish", 20, ["たら", "しめじ", "バター"]),
        Dish("麻婆豆腐", "egg", 20, ["豆腐", "豚ひき肉", "長ねぎ", "豆板醤"], spicy: true),
        Dish("鶏むね肉のチーズ焼き", "meat", 20, ["鶏むね肉", "とろけるチーズ"]),
        Dish("ミートソースパスタ", "noodle", 30, ["スパゲッティ", "合いびき肉", "トマト缶", "たまねぎ"]),
        Dish("あじの開き", "fish", 10, ["あじの開き", "大根"]),
        Dish("厚揚げと小松菜の煮びたし", "egg", 15, ["厚揚げ", "小松菜"]),
        Dish("豚キムチ", "meat", 10, ["豚こま切れ肉", "キムチ", "にら"], spicy: true),
        Dish("クリームシチュー", "meat", 40, ["鶏もも肉", "じゃがいも", "にんじん", "たまねぎ", "シチューのルウ"]),
        Dish("鶏と大根の煮物", "meat", 30, ["鶏もも肉", "大根"]),
        Dish("豚しゃぶサラダ", "meat", 15, ["豚しゃぶ用肉", "レタス", "トマト"]),
        Dish("野菜たっぷり鍋", "meat", 20, ["豚バラ薄切り", "白菜", "長ねぎ", "豆腐"], months: [11, 12, 1, 2]),
        Dish("冷しゃぶそうめん", "noodle", 15, ["そうめん", "豚しゃぶ用肉", "きゅうり"], months: [6, 7, 8, 9]),
    ]
    private typealias Extra = (name: String, buy: [String])
    private static let sides: [Extra] = [
        ("ほうれん草のおひたし", ["ほうれん草"]),
        ("きゅうりの浅漬け", ["きゅうり"]),
        ("トマトのサラダ", ["トマト"]),
        ("かぼちゃの煮物", ["かぼちゃ"]),
        ("ひじきの煮物", ["ひじき", "にんじん"]),
        ("冷ややっこ", ["豆腐"]),
        ("ブロッコリーのごま和え", ["ブロッコリー"]),
        ("きんぴらごぼう", ["ごぼう", "にんじん"]),
        ("ポテトサラダ", ["じゃがいも", "きゅうり"]),
        ("もやしのナムル", ["もやし"]),
        ("キャベツの塩昆布和え", ["キャベツ", "塩昆布"]),
        ("小松菜と油揚げの煮びたし", ["小松菜", "油揚げ"]),
    ]
    private static let soups: [Extra] = [
        ("豆腐とわかめのみそ汁", ["豆腐", "わかめ"]),
        ("なめこのみそ汁", ["なめこ"]),
        ("たまねぎとじゃがいものみそ汁", ["たまねぎ", "じゃがいも"]),
        ("かきたま汁", ["卵"]),
        ("豚汁", ["豚こま切れ肉", "大根", "にんじん"]),
        ("わかめスープ", ["わかめ"]),
        ("コーンスープ", ["コーンスープの素"]),
        ("野菜スープ", ["キャベツ", "にんじん"]),
    ]

    func menu(_ text: String) -> InstantResult {
        let count = Int(text.instantNumber("日分|日間|日") ?? (text.instantMatch("一週間|1週間") ? 7 : 3))
        guard (1...7).contains(count) else { return .ask("何日分にしますか？ 1〜7日で指定してください。") }
        let mild = text.instantMatch("辛(?:い|く)?(?:の|もの|物)?(?:は|が)?(?:だめ|ダメ|苦手|なし|抜き|不可|食べ(?:られ|れ)ない)|子ども|子供|こども")
        let noFish = text.instantMatch("魚(?:は|が)?(?:なし|抜き|苦手|だめ|ダメ|嫌い|きらい)")
        let noMeat = text.instantMatch("肉(?:は|が)?(?:なし|抜き|苦手|だめ|ダメ|嫌い|きらい)")
        let quick = text.instantMatch("時短|簡単|かんたん|早く|はやく|すぐ|15分|10分|手抜き|楽に|らくに")
        let meat = "肉|ベーコン|豚|鶏|牛"
        func allowed(_ item: String) -> Bool { !noMeat || !item.instantMatch(meat) }
        let pool = Self.mains.filter { dish in
            (!mild || !dish.spicy) && (!noFish || dish.kind != "fish") && dish.buy.allSatisfy(allowed)
                && (!quick || dish.minutes <= 20) && (dish.months.isEmpty || dish.months.contains(month))
        }
        let soups = Self.soups.filter { $0.buy.allSatisfy(allowed) }
        guard !pool.isEmpty, !soups.isEmpty else {
            return .ask("この条件に合う献立がありません。どの条件を変更しますか？")
        }

        let seed = rank(dayKey)
        var cursor = seed % pool.count
        var previous: String?
        var used = Set<String>()
        var shopping: [String] = []
        var quantities: [String: Int] = [:]
        var blocks: [InstantBlock] = []
        for day in 0..<count {
            // Repeat a suitable dish before silently dropping an exclusion.
            let indexes = (0..<pool.count).map { (cursor + $0) % pool.count }
            let chosen = indexes.first { !used.contains(pool[$0].name) && pool[$0].kind != previous }
                ?? indexes.first { !used.contains(pool[$0].name) }
                ?? indexes.first { pool[$0].kind != previous }
                ?? cursor
            let main = pool[chosen]
            used.insert(main.name)
            cursor = (chosen + 1) % pool.count
            previous = main.kind
            let side = Self.sides[(seed + day * 5) % Self.sides.count]
            let soup = soups[(seed + day * 3) % soups.count]
            let date = calendar.date(byAdding: .day, value: day, to: now) ?? now
            let items = ["\(main.name)（約 \(main.minutes) 分）", side.name, soup.name]
            blocks.append(.rows("\(day + 1)日目　" + dateLabel(date), items))
            for item in main.buy + side.buy + soup.buy {
                if quantities[item] == nil { shopping.append(item) }
                quantities[item, default: 0] += 1
            }
        }
        let vegetables: Set<String> = ["キャベツ", "たまねぎ", "にんじん", "じゃがいも", "大根", "もやし", "しょうが", "長ねぎ", "にら", "しめじ", "レモン", "レタス", "トマト",
            "白菜", "きゅうり", "小松菜", "ほうれん草", "かぼちゃ", "ブロッコリー", "ごぼう", "なめこ"]
        let pantry: Set<String> = ["しょうゆ", "みりん", "みそ", "片栗粉", "パン粉", "ケチャップ", "バター", "豆板醤", "塩昆布"]
        var groups = Array(repeating: [String](), count: 4)
        let titles = ["買い物・肉と魚", "買い物・野菜", "買い物・そのほか", "家にあるか確かめる物"]
        for item in shopping {
            let category = item.instantMatch(meat + "|鮭|さば|ぶり|たら|あじ") ? 0
                : vegetables.contains(item) ? 1 : pantry.contains(item) ? 3 : 2
            let uses = quantities[item] ?? 1
            let label = uses > 1 && category != 3 ? "\(item)（\(uses)回分）" : item
            groups[category].append(label)
        }
        for index in groups.indices where !groups[index].isEmpty {
            blocks.append(.rows(titles[index], groups[index], check: true))
        }
        return .answer(blocks)
    }

    private typealias Bite = (name: String, place: String, kind: String, months: [Int], hours: Range<Int>)
    private static let bites: [Bite] = [
        ("プリン", "コンビニ", "sweet", [], 0..<29),
        ("シュークリーム", "コンビニ", "sweet", [], 0..<29),
        ("どら焼き", "コンビニ", "sweet", [], 0..<29),
        ("チョコレートをひとかけ", "家", "sweet", [], 0..<29),
        ("はちみつヨーグルト", "家", "sweet", [], 5..<15),
        ("あんバタートースト", "家", "sweet", [], 5..<11),
        ("バナナ", "家", "sweet", [], 0..<29),
        ("ホットミルクにはちみつ", "家", "sweet", [], 20..<28),
        ("アイスクリーム", "コンビニ", "sweet", [5, 6, 7, 8, 9], 0..<29),
        ("かき氷", "お店", "sweet", [6, 7, 8, 9], 10..<19),
        ("焼き芋", "お店", "sweet", [10, 11, 12, 1, 2], 0..<29),
        ("おしるこ", "家", "sweet", [11, 12, 1, 2], 0..<29),
        ("ケーキ屋さんのショートケーキ", "お店", "sweet", [], 10..<20),
        ("たい焼き", "お店", "sweet", [], 10..<20),
        ("フルーツサンド", "コンビニ", "sweet", [], 6..<18),
        ("おにぎり", "コンビニ", "salty", [], 0..<29),
        ("ポテトチップス", "コンビニ", "salty", [], 0..<29),
        ("からあげ", "コンビニ", "salty", [], 0..<29),
        ("チーズとクラッカー", "家", "salty", [], 0..<29),
        ("たまごかけごはん", "家", "salty", [], 0..<29),
        ("フライドポテト", "お店", "salty", [], 10..<23),
        ("みそ汁", "家", "warm", [], 0..<29),
        ("肉まん", "コンビニ", "warm", [10, 11, 12, 1, 2, 3], 0..<29),
        ("うどん", "お店", "warm", [], 10..<22),
        ("おでん", "コンビニ", "warm", [10, 11, 12, 1, 2, 3], 0..<29),
        ("お茶漬け", "家", "warm", [], 0..<29),
        ("ココア", "家", "warm", [], 0..<29),
        ("サラダチキンとサラダ", "コンビニ", "light", [], 0..<29),
        ("冷ややっこ", "家", "light", [], 0..<29),
        ("そば", "お店", "light", [], 10..<21),
        ("ヨーグルトと果物", "家", "light", [], 0..<29),
        ("おかゆ", "家", "light", [], 0..<29),
        ("野菜スープ", "家", "light", [], 0..<29),
        ("カツ丼", "お店", "hearty", [], 10..<22),
        ("ラーメン", "お店", "hearty", [], 10..<26),
        ("牛丼", "お店", "hearty", [], 0..<29),
        ("焼肉弁当", "コンビニ", "hearty", [], 0..<29),
        ("カレーライス", "お店", "hearty", [], 10..<22),
        ("チャーハン", "家", "hearty", [], 0..<29),
    ]

    func snack(_ text: String) -> InstantResult {
        let words = [
            ("sweet", "甘|あま|スイーツ|すいーつ|デザート|おやつ|ケーキ|チョコ|アイス"),
            ("warm", "温か|あったか|あたたか|暖か|寒い|さむい|冷えた"),
            ("light", "さっぱり|あっさり|軽|かるく|ヘルシー|胃が|食欲(?:が)?な"),
            ("hearty", "がっつり|ガッツリ|お腹(?:が)?(?:すいた|空いた|へった|減った)|腹(?:が)?(?:へった|減った)|空腹|はらぺこ|ペコペコ"),
            ("salty", "しょっぱ|塩っぱ|塩気|スナック|小腹|こばら|つまみ"),
        ]
        let fallback = hour >= 22 || hour < 5 ? "light" : (14..<17).contains(hour) ? "sweet" : "hearty"
        let kind = words.first { text.instantMatch($0.1) }?.0 ?? fallback
        let time = hour < 5 ? hour + 24 : hour
        let fits = Self.bites.filter {
            $0.kind == kind && ($0.months.isEmpty || $0.months.contains(month)) && $0.hours.contains(time)
        }
        let seed = rank(dayKey + ":" + kind)
        let ordered = fits.enumerated().map { index, bite in
            (rank("\(seed):\(bite.name):\(index)"), bite)
        }.sorted { $0.0 < $1.0 }.map { $0.1 }
        var suggestions: [Bite] = []
        for place in ["コンビニ", "家", "お店"] {
            if let bite = ordered.first(where: { $0.place == place }) { suggestions.append(bite) }
        }
        for bite in ordered where suggestions.count < 3 {
            if !suggestions.contains(where: { $0.name == bite.name }) { suggestions.append(bite) }
        }
        guard let first = suggestions.first else { return .ask("どんなものを食べたいですか？") }
        let others = suggestions.dropFirst().map { "\($0.name)（\($0.place)）" }
        return .answer([.headline(first.name, first.place + "で"), .rows("ほかの候補", others)])
    }
}
