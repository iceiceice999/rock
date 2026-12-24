import Foundation

extension InstantEngine {
    private func targetDay(_ text: String) -> Date? {
        let today = calendar.startOfDay(for: now)
        func valid(_ year: Int, _ month: Int, _ day: Int) -> Date? {
            guard (1...9999).contains(year),
                  let date = calendar.date(from: DateComponents(year: year, month: month, day: day)),
                  calendar.component(.month, from: date) == month,
                  calendar.component(.day, from: date) == day else { return nil }
            return date
        }
        func next(_ month: Int, _ day: Int) -> Date? {
            // A leap day can be eight years away across a century.
            for y in year...(year + 8) {
                if let date = valid(y, month, day), date >= today { return date }
            }
            return nil
        }

        if let parts = text.instantGroups(#"([0-9]{4})[年/.-]([0-9]{1,2})[月/.-]([0-9]{1,2})日?"#) {
            return valid(Int(parts[1]) ?? 0, Int(parts[2]) ?? 0, Int(parts[3]) ?? 0)
        }
        if let parts = text.instantGroups(#"(?<![0-9.])([0-9]{1,2})[月/]([0-9]{1,2})日?(?![0-9/])"#) {
            return next(Int(parts[1]) ?? 0, Int(parts[2]) ?? 0)
        }
        if let parts = text.instantGroups(#"(今月|来月|再来月)の?([0-9]{1,2})日"#) {
            let shift = parts[1] == "再来月" ? 2 : parts[1] == "来月" ? 1 : 0
            let offset = month - 1 + shift
            return valid(year + offset / 12, offset % 12 + 1, Int(parts[2]) ?? 0)
        }
        let events: [(String, Int, Int)] = [
            ("クリスマスイブ|イブ", 12, 24),
            ("クリスマス", 12, 25),
            ("大晦日|おおみそか", 12, 31),
            ("元日|元旦|お正月|正月|新年", 1, 1),
            ("バレンタイン", 2, 14),
            ("ホワイトデー", 3, 14),
            ("ひな祭り|ひなまつり", 3, 3),
            ("こどもの日|子供の日", 5, 5),
            ("七夕|たなばた", 7, 7),
            ("ハロウィン", 10, 31),
        ]
        for (pattern, month, day) in events where text.instantMatch(pattern) {
            return next(month, day)
        }
        if let parts = text.instantGroups("(今週|来週|再来週)?の?([日月火水木金土])曜"),
           let day = Self.weekdays.firstIndex(of: parts[2]) {
            let shift = parts[1] == "再来週" ? 14 : parts[1] == "来週" ? 7 : 0
            var delta = (day + 6) % 7 - (weekday + 6) % 7 + shift
            if parts[1].isEmpty && delta < 0 { delta += 7 }
            return calendar.date(byAdding: .day, value: delta, to: today)
        }
        if text.instantMatch("あさって|明後日") { return calendar.date(byAdding: .day, value: 2, to: today) }
        if text.instantMatch("あした|明日") { return calendar.date(byAdding: .day, value: 1, to: today) }
        return nil
    }

    func days(_ text: String) -> InstantResult {
        guard let date = targetDay(text) else {
            if text.isEmpty || text.instantMatch("^(今日|きょう|今)(は|の)?(何日|何曜日|日付)?[?。]?$") {
                return .answer([.headline(dateLabel(now), "\(year)年・今日")])
            }
            return .ask("いつまでの日数を数えますか？ 日付や「来週の金曜」を入力してください。")
        }
        let detail = "\(calendar.component(.year, from: date))年" + dateLabel(date)
        if text.instantMatch("何曜|なんよう") && !text.instantMatch("あと|まで|何日|なんにち") {
            let name = Self.weekdays[calendar.component(.weekday, from: date) - 1]
            return .answer([.headline(name + "曜日", detail)])
        }
        let left = calendar.dateComponents([.day], from: calendar.startOfDay(for: now), to: date).day ?? 0
        let label = left == 0 ? "今日です" : left > 0 ? "あと \(left) 日" : "\(-left) 日前"
        var blocks = [InstantBlock.headline(label, detail)]
        if left >= 14 { blocks.append(.note("約 \(left / 7) 週間です。")) }
        return .answer(blocks)
    }

    func letter(_ text: String) -> InstantResult {
        let kinds = [
            ("decline", "断|ことわ|行けな|いけな|参加できな|辞退|遠慮|見送"),
            ("absent", "休み(?:ます|たい)|休む|欠席|遅刻|遅れ(?:ます|る|そう)|体調(?:が)?(?:悪|不良)"),
            ("sorry", "謝|あやま|ごめん|すみません|申し訳|お詫び|おわび"),
            ("schedule", "日程|予定|都合|いつ(?:が|に)|候補日|打ち合わせ|ミーティング|会う日"),
            ("congrats", "おめでと|お祝い|おいわい|誕生日|結婚|合格|昇進|出産"),
            ("thanks", "お礼|おれい|ありがと|感謝|助か"),
        ]
        guard let kind = kinds.first(where: { text.instantMatch($0.1) })?.0 else {
            return .ask("お礼、お断り、お詫び、日程の相談、欠席、お祝いのどれですか？")
        }
        let to = text.instantGroups(#"[^\s、。にへをとの]{1,12}?(?:さん|様|くん|ちゃん)"#)?[0]
            ?? text.instantGroups(#"[^\s、。にへをとの]{0,12}?(?:先生|部長|課長|社長|店長|先輩|お客様|お客さま)"#)?[0]
            ?? "（相手の名前）"
        let topic = text.instantGroups("(?:に|へ)([^、。]{2,20}?)(?:の|を)(?:お礼|お詫び|お祝い|日程|連絡|断|ことわ|謝)")?[1]
        let defaults = ["thanks": "先日の件", "decline": "お誘いの件", "sorry": "この度の件",
                        "schedule": "次回", "absent": "本日の予定について", "congrats": "この度は"]
        let about = topic.map { $0 + "の件" } ?? defaults[kind] ?? ""
        let polite: String
        let casual: String
        switch kind {
        case "thanks":
            polite = "\(to)\n\n\(about)、ありがとうございました。\nおかげさまで、とても助かりました。\n今後ともよろしくお願いいたします。"
            casual = "\(to)\n\(about)、ありがとう！\nすごく助かりました。また声をかけさせてね。"
        case "decline":
            polite = "\(to)\n\n\(about)、お声がけいただきありがとうございます。\nせっかくですが、今回は都合がつかず、見送らせてください。\nまたの機会がありましたら、ぜひお願いいたします。"
            casual = "\(to)\n\(about)、誘ってくれてありがとう。\nごめんね、今回は行けなさそう。また次の機会に誘ってね。"
        case "sorry":
            polite = "\(to)\n\n\(about)、ご迷惑をおかけして申し訳ありません。\n今後は同じ事が起きないよう、気をつけます。\n取り急ぎ、お詫びを申し上げます。"
            casual = "\(to)\n\(about)、ごめんなさい。\n次から気をつけます。本当にごめんね。"
        case "schedule":
            polite = "\(to)\n\n\(about)の日程についてご相談です。\n次のうち、ご都合のよい日時はありますか。\n・\n・\n・\n難しい場合は、ご都合のよい日をいくつか教えてください。"
            casual = "\(to)\n\(about)、いつにしようか？\nこの中で都合のいい日はある？\n・\n・\n・"
        case "absent":
            polite = "\(to)\n\nお疲れさまです。\(about)、本日はお休み（または遅れての参加）をいただけますでしょうか。\nご迷惑をおかけして申し訳ありません。\n急ぎの件があれば、この連絡先までお願いいたします。"
            casual = "\(to)\nごめん、\(about)、今日は休みます（または遅れます）。\nまた連絡するね。"
        case "congrats":
            polite = "\(to)\n\n\(about)、おめでとうございます。\n心よりお祝い申し上げます。\nこれからのご活躍を、楽しみにしています。"
            casual = "\(to)\n\(about)、おめでとう！\n自分の事のようにうれしいです。お祝いさせてね。"
        default: return .ask("用件を教えてください。")
        }
        return .answer([
            .draft("ていねい", polite),
            .draft("くだけた形", casual),
            .note("相手の名前と用件を確かめてください。Noah は送信しません。")
        ])
    }

    func pack(_ text: String) -> InstantResult {
        let count = text.instantMatch("日帰り") ? 0 : text.instantNumber("泊") ?? 1
        guard (0...30).contains(count), count.rounded() == count else {
            return .ask("日帰りから30泊までで、何泊しますか？")
        }
        let nights = Int(count)
        let cold = text.instantMatch("冬|寒|スキー|雪") || (!text.instantMatch("夏|暑") && [11, 12, 1, 2, 3].contains(month))
        let hot = text.instantMatch("夏|暑|海|プール") || (!cold && (6...9).contains(month))
        let title = nights == 0 ? "日帰り" : "\(nights)泊"
        var blocks: [InstantBlock] = [
            .rows(title + "の基本", ["財布", "スマホ", "充電器", "家の鍵", "ハンカチ・ティッシュ", "常備薬"], check: true)
        ]
        if nights > 0 {
            var clothes = ["下着 \(nights) 組", "くつ下 \(nights) 足", "着替え \(min(nights, 4)) 組", "寝る時の服"]
            if cold { clothes += ["上着", "手ぶくろ・マフラー"] }
            if hot { clothes += ["帽子", "日焼け止め"] }
            blocks.append(.rows("着る物", clothes, check: true))
            blocks.append(.rows("洗面", ["歯ブラシ", "洗顔・化粧水", "タオル", "ひげそり・ヘアゴム"], check: true))
        }
        let extras = [
            ("出張|仕事|会議", "仕事", ["名刺", "パソコンと充電器", "資料", "身分証"]),
            ("温泉|銭湯|サウナ", "温泉", ["タオル（大・小）", "替えの下着", "小銭", "ビニール袋"]),
            ("海|プール", "海・プール", ["水着", "ビーチサンダル", "ぬれた物を入れる袋", "飲み物"]),
            ("キャンプ|山|登山|ハイキング", "山・キャンプ", ["雨具", "ライト", "虫よけ", "飲み物と行動食", "モバイルバッテリー"]),
            ("海外|パスポート|国際線", "海外", ["パスポート", "変換プラグ", "保険の証書", "クレジットカード", "現地のお金"]),
            ("子連れ|子ども|子供|赤ちゃん|ベビー", "子ども", ["着替え（多め）", "おやつ", "おむつ・おしりふき", "保険証", "お気に入りのおもちゃ"]),
        ]
        for (pattern, title, items) in extras where text.instantMatch(pattern) {
            blocks.append(.rows(title, items, check: true))
        }
        return .answer(blocks)
    }

    func cards(_ text: String) -> InstantResult {
        let body = text.instantReplace(#"^.*?(?:単語カード|たんごカード|暗記カード|フラッシュカード)(?:に|を)?(?:して|作って|つくって)?[。:\s]*"#)
        let lines = body.instantParts(#"[\n、,;]"#)
        let cards = lines.compactMap { line -> InstantCard? in
            guard let parts = line.instantGroups(#"^(.+?)\s*(?:=|:|→|->)\s*(.+)$"#)
                    ?? line.instantGroups(#"^(\S+)\s+(.+)$"#)
                    ?? line.instantGroups("^(.+?)は(.+)$") else { return nil }
            let front = parts[1].instantTrimmed, back = parts[2].instantTrimmed
            guard (1...60).contains(front.count), (1...120).contains(back.count) else { return nil }
            return InstantCard(front: front, back: back)
        }
        guard cards.count == lines.count, (2...60).contains(cards.count) else {
            return .ask("「単語 意味」の組を2〜60枚分、読点か改行で区切ってください。")
        }
        return .answer([.cards(cards)])
    }

    func clean() -> InstantResult {
        let plan = [
            ("寝室と空気の入れ替え", ["窓を開ける", "布団・シーツを整える", "床の物を元に戻す"]),
            ("玄関", ["靴をしまう", "たたきを掃く", "ドアの取っ手をふく"]),
            ("トイレ", ["便器をこする", "床と便座をふく", "ペーパーを足す"]),
            ("洗面所", ["鏡をふく", "洗面台をこする", "タオルを替える"]),
            ("キッチン", ["シンクを洗う", "コンロをふく", "冷蔵庫の古い物を出す"]),
            ("リビング", ["テーブルの物を元に戻す", "床に掃除機をかける", "ゴミをまとめる"]),
            ("お風呂", ["浴槽をこする", "排水口の髪を取る", "鏡と蛇口をふく"]),
        ]
        let (place, steps) = plan[weekday]
        return .answer([.headline(place, Self.weekdays[weekday] + "曜日の15分"),
                        .rows("5分ずつ", steps, check: true), .clock(900)])
    }

    func timer(_ text: String) -> InstantResult {
        let hours = text.instantNumber("時間") ?? 0
        let minutes = text.instantNumber("分") ?? (text.contains("時間半") ? 30.0 : 0.0)
        let seconds = text.instantNumber("秒") ?? 0
        var total = (hours * 3600 + minutes * 60 + seconds).rounded()
        if total == 0 && text.instantMatch("カップ(?:麺|めん|ラーメン|ヌードル)") { total = 180 }
        guard (1...86400).contains(total), !text.instantMatch("[−-][0-9]") else {
            return .ask("どのくらいはかりますか？ 1秒から24時間まで指定できます。")
        }
        return .answer([.clock(Int(total))])
    }
}
