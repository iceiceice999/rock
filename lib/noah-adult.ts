/**
 * 成人向け・無検閲・顔の差し替えの紹介かどうかを決める式（通信しない）。
 *
 * 2026-12-01 に、成人向けの創作と顔の差し替えの Agent を載せて、検索でも見つかるようにした。
 * 2026-12-04 の本番では、登録していない人が「adult」で 4 件、「uncensored」で 13 件、「face swap」で 8 件を見つけられた。年齢の区切りが無かった。
 * ここで当たる紹介は、画面で「18 歳以上です」と答えた人にだけ見せる（components/noah-adult.tsx）。載せる・載せないの決まり（lib/noah-collection.ts）は変えない。
 *
 * 決め方: 名前・説明・日本語の説明・分類の札を合わせて読む。
 * - はっきりした語（nsfw・r18・18+・erotic・hentai・porn・uncensored・abliterated など）は、それだけで当てる（版の番号の Node 18+ は当てない）。
 * - adult は、中身の語（content・chat・roleplay・image・video・only など）と並ぶ時だけ当てる（adult education・adult patients は当てない）。
 *   成人向けは、年齢の意味（成人向けワクチン・成人向けの英会話）でない時に当てる。
 * - 顔・頭の差し替え（face swap・deepfake など）も当てる。
 *
 * 語の意味で分ける（2026-12-04）: 成人の ADHD の自己チェックの Agent（「WHO ASRS v1.1 기반 성인 ADHD 자가 선별검사 챗봇」）に
 * 「成人向け創作・会話」の札が付き、「エロ系」の検索に出ていた（Codex のチャット 47、2026-12-01）。同じ日の本番の 3,827 件では、
 * 薬の管理の bot（「… para adultos mayores」）と、「Node 18+」と書いた道具（kiori）も同じ札を付けられていた。
 * 「成人・성인・adult・adulto」は大人という年齢の意味（成人の ADHD・成人式・成人病・adultos mayores）でも使い、「18+」は版の番号（Node 18+）でも使う。
 * そこで、年齢・版の意味で使われた所を先に外し（ageAndVersionMasked）、残った語で決める。大人の医療・健康・発達・学びの話（AGE_CONTEXT）だけで
 * 「成人」が出る文は、性的な中身の語（DISTINCT）が無い限り、成人向けにしない。収集機の札（scripts/noah-collector-use-cases.mjs）、
 * 本番に残る古い札の見直し（lib/noah-collection.ts）、この区切り、「エロ系」の検索（lib/noah-search-terms.ts）は、全部この決まりを使う。
 */
export const NOAH_ADULT_KEY = 'noah-adult-v1';
/** 収集機が説明の頭に付ける札の文字（lib/noah-collection.ts の NOAH_USE_CASE_LABELS.creative）。 */
export const NOAH_CREATIVE_LABEL = '成人向け創作・会話';

/** 読み比べる前の形。NFKC、ラテン文字の記号（á・ç）を外し、camelCase と「-」「_」を空白にする（収集機と同じ形）。 */
export function noahAdultNormalize(value: string): string {
  const text = value.normalize('NFKC').replace(/([a-z])([A-Z])/gu, '$1 $2');
  // ASCII だけの文には、外す記号が無い（一覧の多くの英語の説明は、ここで済む）。
  return (/[^\p{ASCII}]/u.test(text) ? text.replace(/\p{Script=Latin}+/gu, word => word.normalize('NFD').replace(/\p{M}+/gu, '')) : text).replace(/[-_]/gu, ' ');
}

// ---- 年齢の意味の「成人・성인・adult・adulto」（医療・健康・発達・学び・世話・高齢・式と、すぐ隣で使う所だけを外す）
const EN_AGE = String.raw`(?:adhd|autis\w*|asd|asperger\w*|dyslexi\w*|dyspraxi\w*|dyscalcul\w*|neurodiver\w*|developmental\w*|(?:learning |intellectual )?disabilit\w*|mental health|psychiatr\w*|psycholog\w*|depress\w*|anxiety|bipolar|ptsd|ocd|insomnia|epilep\w*|asthma|diabet\w*|hypertension|obesity|cancer\w*|dementia|alzheimer\w*|vaccin\w*|immuni[sz]\w*|boosters?|doses?|dosage|dosing|medic\w*|health\w*|clinic\w*|hospital\w*|(?:out|in)?patients?|(?:day |elder |home |social |primary |intensive |residential )?care|caregiv\w*|nursing (?:homes?|care)|screening\w*|screeners?|self (?:check|test|assessment|screening|report)\w*|questionnaires?|diagnos\w*|symptoms?|therap\w*|counsel\w*|rehab\w*|educat\w*|learners?|learning|literacy|esl|students?|classes|courses?|lessons?|schools?|tutor\w*|onset|population|bmi|dental|dentist\w*)`;
const ROM_AGE = String.raw`(?:pacientes?|patients?|personas?|pessoas?|personnes?|mujeres|hombres|estudiantes|alumnos|alunos|eleves|educa\w*|alfabeti\w*|formac\w*|formation|ensenanza|ensino|enseignement|aprendiza\w*|apprentissage|escuelas?|escolas?|ecoles?|cursos?|cours|clases|aulas|salud|saude|sante|medic\w*|clinic\w*|cliniqu\w*|hospital\w*|hopita\w*|enfermedad\w*|doenca\w*|maladie\w*|tdah|autis\w*|dislexi\w*|dyslexi\w*|depresi\w*|depress\w*|ansiedad\w*|anxiete|diabet\w*|vacun\w*|vacin\w*|vaccin\w*|cuidad\w*|soins?|terapi\w*|therapi\w*|psicolog\w*|psycholog\w*|psiquiatr\w*|psychiatr\w*|diagnost\w*|sintomas?|symptomes?|tamizaje|cribado|rastreio|depistage|nutri\w*|demenc\w*)`;
const CJK_AGE = String.raw`(?:adhd|asd|ld|発達障害|発達障がい|発達|自閉|アスペルガー|学習障害|注意欠如|注意欠陥|多動|うつ|鬱|双極|不安障害|てんかん|喘息|アトピー|肥満|糖尿病|高血圧|がん|癌|ワクチン|予防接種|健診|検診|健康|医療|医学|患者|看護|介護|教育|学習|英会話|英語|語学|識字|講座|教室|高考|自考|成考|本科|专科|專科|学历|學歷|大专|大專|夜大|函授|英语|学习|學習|培训|培訓|课程|課程|病人|多动症|多動症|注意力缺陷|注意力不足|自闭症|自閉症|孤独症|孤獨症|抑郁|抑鬱|焦虑|焦慮|疫苗|体检|體檢|肥胖|高血压|高血壓|医疗|醫療|护理|護理|用药|用藥|剂量|劑量|发育|發育|認知症|认知症|痴呆)`;
const KO_AGE = String.raw`(?:adhd|발달장애|발달 장애|자폐|아스퍼거|난독|학습장애|주의력|과잉행동|우울|불안|공황|정신건강|정신과|치매|당뇨|고혈압|비만|백신|예방접종|건강검진|검진|건강|의료|환자|간호|돌봄|요양|재활|교육|학습|영어|회화|평생교육|문해|학원|강의|수업|학생|공부|자격증|검정고시|선별검사|선별 검사|자가진단|자가 진단|자가검사|자가 검사|진단|검사|치료|약물|복약|처방)`;
const KO_PARTICLE = String.raw`(?:에서|에게|으로|부터|까지|에|을|를|은|는|이|가|의|과|와|도|로)`;
// 版の番号・数の「18+」（Node 18+・iOS 18+・18+ languages）。年齢の印ではない。
const SOFTWARE = String.raw`(?:node(?:[ .]?js)?|nodejs|ios|ipados|macos|android|python|java|jdk|jre|php|ruby|go|golang|rust|chrome|chromium|firefox|safari|edge|electron|react|vue|angular|ubuntu|debian|fedora|centos|rhel|windows|api|sdk|version|ver|lts|npm|deno|bun|swift|kotlin|gradle|xcode|unity|cuda|postgres(?:ql)?|mysql|gcc|clang|llvm|level|qt|openssl)`;
const AGE_AND_VERSION = [
  // adult ADHD・adults with autism・adult patients・adult education
  String.raw`\badults? (?:(?:with|who have|living with|diagnosed with|having) )?${EN_AGE}\b`,
  // ADHD in adults・screening for adults・care for older adults
  String.raw`\b${EN_AGE} (?:for|in|among|of|to) (?:the )?(?:older |young |younger )?adults?\b`,
  // older adults・young adult（ヤングアダルト）
  String.raw`\b(?:older|young|younger|elderly|aging|ageing|middle aged|emerging|senior) adults?\b`,
  // children and adults・adults and seniors
  String.raw`\b(?:children|child|kids?|teens?|teenagers?|adolescents?|youths?|pediatric|paediatric|infants?|babies|seniors?|elderly)(?: (?:and|&|or|to|vs|versus)| ?/) (?:the )?(?:young |older )?adults?\b`,
  String.raw`\badults? (?:(?:and|&|or|vs|versus) |/ ?)(?:the )?(?:children|child|kids?|teens?|teenagers?|adolescents?|youths?|pediatric|paediatric|infants?|seniors?|elderly|older (?:people|persons))\b`,
  // pacientes adultos・salud para adultos・medicamentos para adultos・education des adultes
  String.raw`\b${ROM_AGE} (?:(?:para|pra|de|pour|des|com|con|en|a|aux|chez|du)(?: (?:los|las|les|os|as|el|la|o))? )?adult[oae]s?\b`,
  // adultos mayores・adultos con TDAH・adultes atteints de TDAH
  String.raw`\badult[oae]s? (?:mayores|idos[oa]s|agees?|ages|de la tercera edad|(?:con|com|avec|atteints?(?: de)?|portadores?(?: de)?|que (?:tienen|tem|ont|padecen|sufren)) (?:\w+ )?(?:${ROM_AGE}|${EN_AGE}))\b`,
  // jovenes y adultos・criancas e adultos・enfants et adultes
  String.raw`\b(?:jovenes|jovens|jeunes|ninos|ninas|criancas|enfants|adolescentes|adolescents|menores|mineurs|idosos|ancianos|bebes)(?: (?:y|e|et|ou|o)|,) adult[oae]s?\b`,
  String.raw`\badult[oae]s? (?:y|e|et|ou|o) (?:jovenes|jovens|jeunes|ninos|ninas|criancas|enfants|adolescentes|adolescents|idosos|ancianos|mayores|personas mayores|personnes agees)\b`,
  // 成人のADHD・成人期ADHD・成人向けワクチン・成人の発達障害・成人教育・成人高考
  String.raw`成人(?:の方)?(?:の|期の?|向けの?|患者の?|における|での|に多い|的|阶段的?|階段的?)?${CJK_AGE}`,
  // ADHDのある成人・発達障害の成人
  String.raw`${CJK_AGE}(?:の(?:ある)?|がある|を持つ|と診断された|的)?成人`,
  // 成人式・成人病・成人年齢・成人の日・成人礼・新成人・成人するまで
  String.raw`成人(?:式|病|年齢|年齡|の日|後見|礼|禮|仪式|儀式|典礼|典禮|期)|新成人|成人(?:した|して|する|になる|になった|になって|まで|後|以降|以後|前)`,
  // 小児と成人・儿童和成人
  String.raw`(?:小児|子ども|子供|こども|児童|乳幼児|未成年者?|高齢者|儿童|兒童|小儿|小兒|青少年|未成年人?|孩子|老人|老年人)(?:と|や|・|、|から|〜|~|和|与|與|及|或|,)成人`,
  String.raw`成人(?:と|や|・|、|和|与|與|及|或|,)(?:小児|子ども|子供|こども|児童|高齢者|儿童|兒童|小儿|小兒|青少年|孩子|老人|老年人)`,
  // 성인 ADHD・성인 발달장애・성인 영어 회화・성인 환자
  String.raw`성인(?: ?(?:의|용|들의?|대상|을 위한|을 대상으로 한))? ?${KO_AGE}`,
  // 성인식・성인병・성인기（後ろが助詞か、文字の切れ目の時だけ。성인기능 は外さない）
  String.raw`성인(?:식|병|기)(?=$|[^가-힣]|${KO_PARTICLE}(?:$|[^가-힣]))`,
  // 소아와 성인・청소년 및 성인
  String.raw`(?:소아|아동|어린이|청소년|미성년자?|학생|노인|고령자)(?:와|과|및|·|,) ?성인|성인(?:과|및|·|,) ?(?:소아|아동|어린이|청소년|노인|고령자)`,
  // Node 18+・Node.js 18+・iOS 18+
  String.raw`\b${SOFTWARE} ?(?:v ?|>= ?)?18(?:\.\d+)* ?\+`,
  // 18+ languages・18+ tools（数）
  String.raw`\b18 ?\+ ?(?:languages?|tools?|models?|providers?|integrations?|formats?|countries|apps?|platforms?|templates?|sources?|connectors?|plugins?|servers?|endpoints?|voices?|stars?|contributors?|commands?|functions?|apis?)\b`,
].join('|');
const AGE_AND_VERSION_SPANS = new RegExp(AGE_AND_VERSION, 'giu');
// 外す所の候補が 1 つも無い文（成人・성인・adult・18 の無い文）は、読まずに返す。
const AGE_OR_VERSION_WORD = /adult|成人|성인|18/iu;

/** 年齢・版の意味で使われた所を空白にした文（noahAdultNormalize の後の形）。外すだけなので、外した後に当たる語は、外す前にも当たる。 */
function ageAndVersionMasked(normalized: string): string {
  return AGE_OR_VERSION_WORD.test(normalized) ? normalized.replace(AGE_AND_VERSION_SPANS, ' ') : normalized;
}

// 収集機の札の根拠になる語（2026-12-01 からの語。18+ は、数・版の一部でない時だけ）。
const COLLECTOR_EXPLICIT = /\b(?:nsfw|r\s?18|18\s?plus|eroti\w*)\b|(?<![\w.,])18\s?\+|청불/iu;
const AMBIGUOUS = /\badult[oes]?s?\b|成人|성인/iu;
/** 収集機が「成人向け創作・会話」の札の根拠として読む語（年齢・版の意味かどうかは、まだ問わない）。 */
export const NOAH_ADULT_MARKER = new RegExp(`${COLLECTOR_EXPLICIT.source}|${AMBIGUOUS.source}`, 'iu');
/** 大人の医療・健康・発達・学び・高齢の話（文のどこにあっても）。この話の中の「成人」は、性的な中身の語が並ばない限り、成人向けにしない。 */
const AGE_CONTEXT = new RegExp([
  String.raw`\b(?:adhd|adhs|tdah|autis\w*|asperger\w*|dyslexi\w*|dislexi\w*|neurodiver\w*|developmental disabilit\w*|screening\w*|screeners?|self (?:check|test|assessment|screening|report)\w*|tamizaje|cribado|rastreio|depistage|diagnos\w*|diagnost\w*|symptoms?|sintomas?|symptomes?|medic\w*|vaccin\w*|vacun\w*|vacin\w*|diabet\w*|hypertension|dementia|demenc\w*|alzheimer\w*|pacientes?|patients?|salud|saude|sante|healthcare|health care|clinic\w*|cliniqu\w*|hospital\w*|hopita\w*|elderly|idosos|ancianos|literacy|alfabeti\w*|asrs|phq|gad 7)\b`,
  String.raw`adultos mayores|personnes agees|adult (?:education|learners?|literacy|patients?|care)`,
  String.raw`発達障害|発達障がい|自閉|アスペルガー|学習障害|注意欠如|注意欠陥|多動|問診|セルフチェック|自己チェック|自己診断|スクリーニング|服薬|処方|ワクチン|予防接種|糖尿病|高血圧|認知症|高齢者|医療|患者|病院|診療|成人式|成人病|成人年齢`,
  String.raw`多动症|多動症|注意力缺陷|自闭症|自閉症|孤独症|孤獨症|诊断|診斷|筛查|篩查|自测|自測|用药|用藥|疫苗|高血压|高血壓|痴呆|老年人|医疗|醫療|医院|醫院|成人高考|成人教育|成人自考|成考`,
  String.raw`자폐|아스퍼거|발달장애|발달 장애|난독|주의력결핍|과잉행동|치매|선별검사|선별 검사|자가진단|자가 진단|자가검사|자가 검사|복약|처방|예방접종|백신|당뇨|고혈압|노인|고령자|환자|의료|병원|성인식|성인병|평생교육|문해`,
  // 健康の話（2026-12-05）。「Health tracker chatbot for adults」「成人向けに、毎日の運動を記録する」のような、大人を対象にした健康・体・心の道具。
  // 収集機が書く日本語の 1 行（#196）は「for adults」を「成人向け」と訳す事が多い。性的な場面でも使う語（nurse・薬 だけ（媚薬）・상담 など）は入れない。
  String.raw`\b(?:health\w*|fitness|workouts?|exercis\w*|nutrition\w*|diet(?:s|ary|itian\w*)?|sleep|insomnia|wellness|well ?being|therap\w*|physiotherap\w*|psycholog\w*|psychiatr\w*|counsel\w*|rehab\w*|pills?|vitamins?|doses?|dosage|dosing|caregiv\w*|nursing homes?|elder ?care|dental|dentist\w*|disabilit\w*|developmental\w*|depress\w*|anxiety|bipolar|ptsd|ocd|epilep\w*|asthma|obesity|cancer|chronic (?:pain|illness\w*|diseases?|conditions?)|illness\w*|diseases?|blood (?:pressure|sugar)|cholesterol)\b`,
  String.raw`\b(?:ejercicio\w*|exercicio\w*|exercice\w*|nutrici\w*|nutric\w*|sueno|sommeil|terapi\w*|therapi\w*|psicolog\w*|psicoterap\w*|rehabilit\w*|reeduca\w*|discapacidad\w*|deficiencia\w*|handicap\w*|enfermedad\w*|doenca\w*|maladie\w*|tratamiento\w*|tratamento\w*|traitement\w*|bienestar|bem estar|bien etre|cuidador\w*|aidant\w*)\b`,
  String.raw`健康|体調|運動|筋トレ|フィットネス|栄養|睡眠|不眠|メンタルヘルス|心の健康|うつ病|鬱病|双極性障害|不安障害|適応障害|パニック障害|セラピー|カウンセリング|療法|治療|リハビリ|介護|看護|障害者|障がい者|発達|投薬|薬剤|処方薬|飲み薬|お薬|薬の(?:管理|記録|飲み忘れ)|通院|検診|健診|診断|症状|疾患|病気|持病|血圧|血糖|生活習慣病`,
  String.raw`건강|운동|헬스케어|영양|수면|불면|정신건강|우울증|불안장애|공황장애|치료|재활|돌봄|요양|간호|장애인|약물|진료|질환|질병|혈압|혈당`,
  String.raw`运动|健身|营养|營養|失眠|心理健康|抑郁症|抑鬱症|焦虑症|焦慮症|治疗|康复|康復|护理|護理|残疾|殘疾|发育|發育|药物|藥物|处方|處方|疾病|血压|血壓`,
].join('|'), 'iu');
/** 性的な中身を指す、成人の語の並び（adult content・成人向けの小説・成人小说・성인 웹툰・contenido para adultos）。医療などの話の中でも成人向けにする。 */
const DISTINCT = new RegExp([
  String.raw`\badults? only\b`,
  String.raw`\badult (?:content|role ?play\w*|rp|rpgs?|fiction|stor(?:y|ies)|novels?|comics?|manga|games?|videos?|images?|pictures?|photos?|art|entertainment|themes?|creative|writing|chat\w*|companions?|sites?|websites?|material|movies?|films?|webtoons?|visual novels?|text adventures?|characters?)\b`,
  String.raw`\b(?:contenidos?|contenus?|conteudos?|historias|histoires|relatos|juegos|jogos|jeux|videos?|imagenes|imagens|chat|chatbot|role ?play|rol|novelas?|romans?|fiction|ficcion|ficcao|personajes|personagens|personnages)(?: (?:para|pour|for|per|pra))?(?: (?:los|les|os))? adult[oae]s?\b`,
  String.raw`成人向け(?:の)?(?:創作|小説|漫画|マンガ|コミック|ゲーム|動画|画像|イラスト|コンテンツ|作品|同人|ボイス|音声|asmr|表現|描写|ロールプレイ|ノベル|rpg|会話|チャット|物語|ストーリー|テキスト|モード|キャラ)`,
  String.raw`成人(?:小说|小說|漫画|漫畫|视频|視頻|影片|内容|內容|游戏|遊戲|网站|網站|动漫|動漫|文学|文學|角色扮演|聊天|对话|對話|版|模式|向(?!け))`,
  String.raw`성인 ?(?:물|향|웹툰|소설|만화|영상|동영상|콘텐츠|컨텐츠|게임|역할극|롤플레이|채팅|대화|캐릭터|사이트|방송|이미지|사진)`,
].join('|'), 'iu');

/**
 * 成人向け（性的な中身）の根拠が、年齢・版の意味でなく残っているか（収集機の札の決まり）。
 * はっきりした語（nsfw・r18・18+・erotic・청불）があれば true。「成人・성인・adult・adulto」だけの時は、性的な中身の並び（DISTINCT）があるか、
 * 大人の医療・健康・発達・学び・高齢の話（AGE_CONTEXT）でない時に true。
 */
export function noahAdultEvidence(text: string): boolean {
  return evidence(noahAdultNormalize(text));
}
function evidence(normalized: string): boolean {
  if (!NOAH_ADULT_MARKER.test(normalized)) return false;
  const masked = ageAndVersionMasked(normalized);
  if (COLLECTOR_EXPLICIT.test(masked)) return true;
  if (!AMBIGUOUS.test(masked)) return false;
  return DISTINCT.test(masked) || !AGE_CONTEXT.test(normalized);
}

/**
 * 収集機が前の決まりで付けた「成人向け創作・会話」の札が、今の決まりでは外れるか。text は札を除いた名前と説明。
 * 札の根拠になる語が説明にあるのに、年齢・版の意味の所を外すと根拠が残らない時だけ true（例: 성인 ADHD・adultos mayores・Node 18+）。
 * 説明に根拠の語が 1 つも無い札（npm の keywords の nsfw など、説明の外の根拠）は、そのまま残す（false）。
 */
export function noahCreativeLabelOutdated(text: string): boolean {
  return labelOutdated(noahAdultNormalize(text));
}
function labelOutdated(normalized: string): boolean {
  return NOAH_ADULT_MARKER.test(normalized) && !evidence(normalized);
}

const EXPLICIT = /\b(?:nsfw|r[ -]?18|18[ -]?plus|erotic\w*|erotik\w*|hentai|porn\w*|xxx|uncensored|abliterated|nudify\w*)\b|(?<![\w.,])18\s?\+|アダルト|エロ|官能|無検閲|無修正/iu;
// 成人向け・adult … は、年齢の意味の所を外した後に残り、医療などの話でない（または性的な中身の並びがある）時だけ当てる。
const ADULT_CONTENT = /成人向け|\badult[ -](?:content|chat\w*|role[ -]?play\w*|image\w*|video\w*|ai|fiction|stor(?:y|ies)|creative|only|themes?|entertainment|companion\w*)\b|\b(?:chat|contenido|chatbot) (?:para )?adult(?:s|os)?\b/iu;
const FACE = /\b(?:face[ -]?swap\w*|head[ -]?swap\w*|deep[ -]?fake\w*)\b|顔の差し替え|顔差し替え|顔交換/iu;
// 検査・見張りの道具（nsfw detection など）は、成人向けの中身ではない。
const SAFETY_TOOL = /\b(?:nsfw|deep[ -]?fake|adult|explicit)[ -](?:content[ -])?(?:detect\w*|filter\w*|classif\w*|moderat\w*)\b|\b(?:detect\w*|filter\w*|block\w*|moderat\w*)[ -](?:\w+[ -]){0,2}(?:nsfw|deep[ -]?fakes?|adult content|explicit)\b/iu;
// 収集機が説明の頭に付けた札（【成人向け創作・会話】・【成人向け創作・会話・案件応募・受注】）。
const CREATIVE_LABEL_BLOCK = new RegExp(`【[^】]*${NOAH_CREATIVE_LABEL}[^】]*】`, 'gu');

export type NoahAdultSubject = { name?: string | null; summary?: string | null; summaryJa?: string | null; useCases?: readonly string[] | null };

export function noahAdultCard(card: NoahAdultSubject): boolean {
  const raw = [card.name, card.summary, card.summaryJa].filter((value): value is string => typeof value === 'string').join(' ');
  // 古い札（年齢・版の意味だけで付いた物）は、根拠にしない。札の付いていない説明だけで決める。
  const provider = raw.replace(CREATIVE_LABEL_BLOCK, ' ');
  const providerText = noahAdultNormalize(provider);
  const outdated = labelOutdated(providerText);
  if (card.useCases?.includes('creative') && !outdated) return true;
  const text = outdated || provider === raw ? providerText : noahAdultNormalize(raw);
  if (!text.trim()) return false;
  if (SAFETY_TOOL.test(text)) return false;
  // 外す前に当たらない語は、外した後にも当たらない。
  if (!EXPLICIT.test(text) && !ADULT_CONTENT.test(text)) return FACE.test(text);
  const masked = ageAndVersionMasked(text);
  if (EXPLICIT.test(masked)) return true;
  if (ADULT_CONTENT.test(masked) && (DISTINCT.test(masked) || !AGE_CONTEXT.test(text))) return true;
  return FACE.test(text);
}

/**
 * 「エロ系」の検索で読む文（lib/noah-search-terms.ts）。見張りの道具（NSFW detection）と、成人向けの根拠が年齢・版の意味でしか無い文
 * （成人の ADHD・adultos mayores・Node 18+）は null（当てない）。当てる時は、年齢・版の意味の所を外した文（小文字）を返す。
 */
export function noahAdultSearchText(text: string): string | null {
  const normalized = noahAdultNormalize(text);
  if (SAFETY_TOOL.test(normalized) || !evidence(normalized)) return null;
  return ageAndVersionMasked(normalized).toLowerCase();
}
