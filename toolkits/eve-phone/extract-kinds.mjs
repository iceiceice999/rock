// 抜き出しの種類。hold の種類は、学習と検証に 1 つも出さず、「知らない項目でもできるか」の試験だけに使う。
// 並びは [何を探すか, 項目…]。1 つだけの物（会の知らせなど）は one: true。
export const KINDS = [
  { id: 'tasks', about: 'jobs people still have to do, who does each, and by when', en: ['tasks still to do', 'task', 'who', 'due'], zh: ['还没做的事', '事项', '负责人', '期限'], ja: ['まだ終わっていない仕事', 'やる事', '担当', '期限'] },
  { id: 'event', one: true, about: 'an event or meeting: its date, start time and place', en: ['the event', 'date', 'start time', 'place'], zh: ['活动', '日期', '开始时间', '地点'], ja: ['予定', '日付', '開始時刻', '場所'] },
  { id: 'shopping', about: 'things bought or to buy, with quantity and price', en: ['things bought', 'item', 'quantity', 'price'], zh: ['买的东西', '物品', '数量', '价格'], ja: ['買った物', '品物', '個数', '値段'] },
  { id: 'expenses', about: 'payments: the date, the shop, the amount', en: ['payments', 'date', 'shop', 'amount'], zh: ['付款', '日期', '商店', '金额'], ja: ['支払い', '日付', '店', '金額'] },
  { id: 'people', about: 'people introduced in the text and the role of each', en: ['people and their roles', 'name', 'role'], zh: ['人物和职务', '姓名', '职务'], ja: ['人と役割', '名前', '役割'] },
  { id: 'bookings', about: 'reservations: the name, the date, the number of guests', en: ['reservations', 'name', 'date', 'guests'], zh: ['预订', '姓名', '日期', '人数'], ja: ['予約', '名前', '日付', '人数'] },
  { id: 'deliveries', about: 'orders on the way: order number, contents, arrival day', en: ['orders', 'order number', 'contents', 'arrival'], zh: ['订单', '订单号', '内容', '到货日'], ja: ['注文', '注文番号', '中身', '届く日'] },
  { id: 'terms', about: 'rules or contract terms: when each applies and what it costs or limits', en: ['rules', 'condition', 'what happens'], zh: ['规定', '条件', '结果'], ja: ['決まり', '条件', 'どうなるか'] },
  { id: 'schedule', about: 'a timetable: the time and what happens', en: ['the timetable', 'time', 'activity'], zh: ['日程', '时间', '内容'], ja: ['一日の流れ', '時刻', 'する事'] },
  { id: 'recipe', about: 'ingredients with their amounts, inside a recipe', en: ['ingredients', 'ingredient', 'amount'], zh: ['材料', '材料名', '用量'], ja: ['材料', '材料名', '分量'] },
  { id: 'complaints', about: 'customer comments: the product, the problem, what the customer wants', en: ['complaints', 'product', 'problem', 'wish'], zh: ['投诉', '产品', '问题', '希望'], ja: ['苦情', '商品', '困っている事', '希望'] },
  { id: 'loans', about: 'things lent out: the thing, the borrower, the return day', en: ['things lent out', 'thing', 'borrower', 'return day'], zh: ['借出的东西', '物品', '借的人', '归还日'], ja: ['貸した物', '物', '借りた人', '返す日'] },
  { id: 'transport', hold: true, about: 'trains or buses: where to, departure time, platform or stop', en: ['departures', 'destination', 'departure time', 'platform'], zh: ['车次', '目的地', '出发时间', '站台'], ja: ['乗り物', '行き先', '出発時刻', '乗り場'] },
  { id: 'lost', hold: true, about: 'lost property: the thing, where it was found, its colour', en: ['lost property', 'thing', 'where found', 'colour'], zh: ['失物', '物品', '发现地点', '颜色'], ja: ['落とし物', '物', '見つかった場所', '色'] },
  { id: 'jobs', hold: true, about: 'job openings: the position, the pay, the working hours', en: ['job openings', 'position', 'pay', 'hours'], zh: ['招聘', '职位', '薪水', '工作时间'], ja: ['求人', '職種', '給料', '勤務時間'] },
];
