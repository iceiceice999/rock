/**
 * 会社（運営）が受け取るお金の決まり。定数だけを置く。率と名目は、ここ 1 か所だけに書く（ほかの file は、ここから読む）。
 * 根拠: docs/precedents/rulings/noah-fees.md の 4 章（R-noah-fees-01〜04）と、docs/structure/05-business.md の「料金が発生する三つの場面」（2026-12-21 本人決定）。
 * 変えるのは本人。自動で稼いだ分から会社が取る形は、決まっていないので置かない（R-noah-fees-05）。
 */

/**
 * R-noah-fees-02: 使う人と作り手から会社が受け取ってよい名目は 3 つだけ。完成した製品の代金・eSIM の利用料・Agent の丸ごとの売り買いが成立した時の手数料。
 * OPERATOR_REVENUE_KINDS は、使う人と作り手に請求して、会社に入る行だけに当てる。モデルの提供元からの掲載料（R-eve-model-shelf-02）には当てない。
 */
export const OPERATOR_REVENUE_KINDS = ['product_price', 'esim_fee', 'title_sale_fee'] as const;
export type OperatorRevenueKind = (typeof OPERATOR_REVENUE_KINDS)[number];

/** R-noah-fees-03: Agent の丸ごとの売り買いが成立した時の手数料は、代金の 16%（1 万分率）。元の Agent の作者への分配を、この中に含む。 */
export const TITLE_SALE_FEE_BPS = 1_600;
/** R-noah-fees-03: 払うのは売り手。買い手に手数料を足さない。 */
export const TITLE_SALE_FEE_PAYER = 'seller' as const;
/** R-noah-fees-03: 最低額は置かない。 */
export const TITLE_SALE_FEE_MIN_MINOR = 0;

/** R-noah-fees-01: 利用者が作った Agent が使われた時・買い切りで売れた時の、会社の取り分は 0%。 */
export const USAGE_TAKE_BPS = 0;

/** R-noah-fees-04: 応援・寄付から、会社は取らない。 */
export const SUPPORT_TAKE_BPS = 0;

/**
 * R-noah-fees-06: 応援の上乗せの計算に使う、決済の実費の率（1 万分率。360 = 3.6%）。会社の取り分ではない（SUPPORT_TAKE_BPS は 0 のまま）。
 * 候補。決済の会社が決まったら、その会社の実費の率に、コードの変更で替える。設定の文字（NOAH_AKIRA_RULES）からは変えられない。
 */
export const SUPPORT_SURCHARGE_BPS = 360;
