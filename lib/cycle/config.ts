import type { CycleCategory, IndicatorDef, IndicatorSource } from './types'

/** Stored in `macro_series` as `cycle:<id>`; `date` is the first day of the OBSERVATION month (not the release day). */
export const SERIES_PREFIX = 'cycle:'
export const seriesName = (id: string): string => `${SERIES_PREFIX}${id}`

export const CATEGORY_LABEL: Record<CycleCategory, string> = {
  leading: '領先指標',
  coincident: '同時指標',
  lagging: '落後指標',
}

export const CATEGORY_HINT: Record<CycleCategory, string> = {
  leading: '先於景氣轉折，用來預判方向',
  coincident: '與景氣同步，確認現在狀態',
  lagging: '落後於景氣，用來確認趨勢已成形',
}

/** CSV files inside the NDC 景氣指標及燈號 open-data bundle (data.gov.tw dataset 6099). */
export const NDC_FILES = {
  composite: '景氣指標與燈號.csv',
  leading: '領先指標構成項目.csv',
  coincident: '同時指標構成項目.csv',
  lagging: '落後指標構成項目.csv',
} as const

/** Official composite indexes, detrended ("不含趨勢"): 100 = trend, above = expanding faster than trend. */
export const COMPOSITES = [
  { id: 'tw-leading', category: 'leading', label: '領先指標', column: '領先指標不含趨勢指數' },
  { id: 'tw-coincident', category: 'coincident', label: '同時指標', column: '同時指標不含趨勢指數' },
  { id: 'tw-lagging', category: 'lagging', label: '落後指標', column: '落後指標不含趨勢指數' },
] as const satisfies ReadonlyArray<{ id: string; category: CycleCategory; label: string; column: string }>

export const COMPOSITE_BASELINE = 100

export const SIGNAL_SCORE = { id: 'tw-signal-score', column: '景氣對策信號綜合分數' } as const

/** Official 景氣對策信號 bands (composite score 9–45). */
export const SIGNAL_BANDS = [
  { max: 16, label: '藍燈', meaning: '景氣低迷', tone: 'bearish' },
  { max: 22, label: '黃藍燈', meaning: '景氣欠佳，需注意', tone: 'bearish' },
  { max: 31, label: '綠燈', meaning: '景氣穩定', tone: 'flat' },
  { max: 37, label: '黃紅燈', meaning: '景氣轉向熱絡', tone: 'bullish' },
  { max: 45, label: '紅燈', meaning: '景氣熱絡，亦是過熱區', tone: 'bullish' },
] as const

/** Band a 景氣對策信號 composite score falls into (scores above the top band count as the top band). */
export function bandForScore(score: number): (typeof SIGNAL_BANDS)[number] {
  return SIGNAL_BANDS.find(b => score <= b.max) ?? SIGNAL_BANDS[SIGNAL_BANDS.length - 1]
}

const ndc = (file: string, column: string): IndicatorSource => ({ kind: 'ndc', file, column })
const fred = (id: string, aggregate: 'month' | 'mean'): IndicatorSource => ({ kind: 'fred', id, aggregate })

const { leading: L, coincident: C, lagging: G } = NDC_FILES

export const INDICATORS: readonly IndicatorDef[] = [
  // ── 台灣領先 ─────────────────────────────────────────────
  {
    id: 'tw-export-orders', category: 'leading', region: 'TW', label: '外銷訂單動向指數', unit: '',
    source: ndc(L, '外銷訂單動向指數(以家數計)'), transform: 'level', risingIsBullish: true,
    up: '接單轉強的廠商變多，出口與電子股後續營收看好', down: '接單轉弱，出口與電子股營收承壓',
  },
  {
    id: 'tw-m1b', category: 'leading', region: 'TW', label: '貨幣總計數 M1B 年增率', unit: '%',
    source: ndc(L, '貨幣總計數M1B(百萬元)'), transform: 'yoy', risingIsBullish: true,
    up: '市場資金活水增加，股市量能與評價偏支撐', down: '資金退潮，股市動能偏弱',
  },
  {
    id: 'tw-stock-index', category: 'leading', region: 'TW', label: '股價指數 年增率', unit: '%',
    source: ndc(L, '股價指數(Index1966=100)'), transform: 'yoy', risingIsBullish: true,
    up: '股市本身走強（注意：此項已被計入領先指標，有自我參照）', down: '股市走弱，會拉低領先指標',
  },
  {
    id: 'tw-net-entry', category: 'leading', region: 'TW', label: '受僱員工淨進入率', unit: '%',
    source: ndc(L, '工業及服務業受僱員工淨進入率(%)'), transform: 'level', risingIsBullish: true,
    up: '企業擴編，景氣前景樂觀，內需股受惠', down: '企業縮編，景氣降溫',
  },
  {
    id: 'tw-building-starts', category: 'leading', region: 'TW', label: '建築物開工面積 年增率', unit: '%',
    source: ndc(L, '建築物開工樓地板面積(住宅類住宅、商業辦公、工業倉儲)(千平方公尺)'), transform: 'yoy', risingIsBullish: true,
    up: '營建投資轉熱，營建與內需族群受惠', down: '投資意願保守，營建降溫（數值波動大，看趨勢）',
  },
  {
    id: 'tw-semi-equipment', category: 'leading', region: 'TW', label: '半導體設備進口 年增率', unit: '%',
    source: ndc(L, '名目半導體設備進口(新臺幣百萬元)'), transform: 'yoy', risingIsBullish: true,
    up: '晶圓廠擴產，半導體與設備供應鏈利多，常領先產能與營收', down: '擴產放緩，設備鏈訂單轉弱',
  },
  // ── 台灣同時 ─────────────────────────────────────────────
  {
    id: 'tw-industrial-production', category: 'coincident', region: 'TW', label: '工業生產指數 年增率', unit: '%',
    source: ndc(C, '工業生產指數(Index2021=100)'), transform: 'yoy', risingIsBullish: true,
    up: '製造業產出擴張，企業獲利改善', down: '產出萎縮，景氣放緩',
  },
  {
    id: 'tw-electricity', category: 'coincident', region: 'TW', label: '企業總用電量 年增率', unit: '%',
    source: ndc(C, '電力(企業)總用電量(十億度)'), transform: 'yoy', risingIsBullish: true,
    up: '產業活動熱絡', down: '產業活動降溫',
  },
  {
    id: 'tw-mfg-sales', category: 'coincident', region: 'TW', label: '製造業銷售量指數 年增率', unit: '%',
    source: ndc(C, '製造業銷售量指數(Index2021=100)'), transform: 'yoy', risingIsBullish: true,
    up: '製造業出貨增加，營收動能佳', down: '出貨減少，營收轉弱',
  },
  {
    id: 'tw-wholesale-retail', category: 'coincident', region: 'TW', label: '批發零售餐飲營業額 年增率', unit: '%',
    source: ndc(C, '批發、零售及餐飲業營業額(十億元)'), transform: 'yoy', risingIsBullish: true,
    up: '內需消費強勁，零售與內需股受惠', down: '消費降溫，內需股承壓',
  },
  {
    id: 'tw-overtime', category: 'coincident', region: 'TW', label: '工業及服務業加班工時', unit: '小時',
    source: ndc(C, '工業及服務業加班工時(小時)'), transform: 'level', risingIsBullish: true,
    up: '廠商用加班應付訂單，景氣升溫', down: '訂單減少，加班縮減，景氣降溫',
  },
  {
    id: 'tw-exports', category: 'coincident', region: 'TW', label: '海關出口值 年增率', unit: '%',
    source: ndc(C, '海關出口值(十億元)'), transform: 'yoy', risingIsBullish: true,
    up: '出口成長，AI 與電子需求強，台股獲利動能佳', down: '出口衰退，台股獲利預期下修',
  },
  {
    id: 'tw-machinery-imports', category: 'coincident', region: 'TW', label: '機械及電機設備進口 年增率', unit: '%',
    source: ndc(C, '機械及電機設備進口值(十億元)'), transform: 'yoy', risingIsBullish: true,
    up: '企業資本支出增加，擴產意願強', down: '資本支出縮減，擴產放緩',
  },
  // ── 台灣落後 ─────────────────────────────────────────────
  {
    id: 'tw-unemployment', category: 'lagging', region: 'TW', label: '失業率', unit: '%',
    source: ndc(G, '失業率(%)'), transform: 'level', risingIsBullish: false,
    up: '景氣轉弱已傳導到就業，內需與消費股承壓', down: '就業穩健，內需有支撐',
  },
  {
    id: 'tw-unit-labor-cost', category: 'lagging', region: 'TW', label: '製造業單位產出勞動成本指數', unit: '',
    source: ndc(G, '製造業單位產出勞動成本指數(2021=100)'), transform: 'level', risingIsBullish: false,
    up: '成本壓力上升，毛利率承壓', down: '成本壓力下降，利潤空間較大',
  },
  {
    id: 'tw-lending-rate', category: 'lagging', region: 'TW', label: '五大銀行新承做放款利率', unit: '%',
    source: ndc(G, '五大銀行新承做放款平均利率(年息百分比)'), transform: 'level', risingIsBullish: false,
    up: '資金成本上升，估值與房市承壓', down: '資金成本下降，利於評價',
  },
  {
    id: 'tw-credit', category: 'lagging', region: 'TW', label: '金融機構放款與投資 年增率', unit: '%',
    source: ndc(G, '全體金融機構放款與投資(10億元)'), transform: 'yoy', risingIsBullish: true,
    up: '信用擴張，企業與民間資金充裕', down: '信用收縮，資金趨緊',
  },
  {
    id: 'tw-inventory', category: 'lagging', region: 'TW', label: '製造業存貨價值 年增率', unit: '%',
    source: ndc(G, '製造業存貨價值(千元)'), transform: 'yoy', risingIsBullish: false,
    up: '庫存堆高，需求不如預期，之後恐砍單去庫存', down: '去庫存進行中；降到底、訂單回升是落底訊號',
  },
  // ── 美國領先 ─────────────────────────────────────────────
  {
    id: 'us-yield-curve', category: 'leading', region: 'US', label: '殖利率曲線（10Y−2Y）', unit: '%',
    source: fred('T10Y2Y', 'mean'), transform: 'level', risingIsBullish: true,
    up: '曲線轉陡，常伴隨降息或景氣復甦', down: '趨平或倒掛（低於 0）是衰退預警，但常領先 12–18 個月',
  },
  {
    id: 'us-jobless-claims', category: 'leading', region: 'US', label: '初領失業救濟金（月均）', unit: '人',
    source: fred('ICSA', 'mean'), transform: 'level', risingIsBullish: false,
    up: '裁員增加，勞動市場轉弱，偏利空', down: '就業穩定，偏利多',
  },
  {
    id: 'us-building-permits', category: 'leading', region: 'US', label: '新屋建築許可', unit: '千戶',
    source: fred('PERMIT', 'month'), transform: 'level', risingIsBullish: true,
    up: '營建前景轉強，景氣預期樂觀', down: '營建降溫，景氣預期保守',
  },
  {
    id: 'us-sentiment', category: 'leading', region: 'US', label: '密大消費者信心', unit: '',
    source: fred('UMCSENT', 'month'), transform: 'level', risingIsBullish: true,
    up: '消費者信心回升，消費與風險偏好改善', down: '信心下滑，消費轉保守',
  },
  // ── 美國同時 ─────────────────────────────────────────────
  {
    id: 'us-payrolls', category: 'coincident', region: 'US', label: '非農就業 年增率', unit: '%',
    source: fred('PAYEMS', 'month'), transform: 'yoy', risingIsBullish: true,
    up: '就業擴張，景氣強；但過熱會讓 Fed 延後降息', down: '就業放緩，景氣降溫，但可能提高降息預期',
  },
  {
    id: 'us-industrial-production', category: 'coincident', region: 'US', label: '工業生產 年增率', unit: '%',
    source: fred('INDPRO', 'month'), transform: 'yoy', risingIsBullish: true,
    up: '美國製造與工業需求強，利多出口鏈', down: '工業需求轉弱',
  },
  {
    id: 'us-retail-sales', category: 'coincident', region: 'US', label: '零售銷售 年增率', unit: '%',
    source: fred('RSAFS', 'month'), transform: 'yoy', risingIsBullish: true,
    up: '消費強勁，企業營收有支撐', down: '消費疲弱，終端需求下滑',
  },
  // ── 美國落後 ─────────────────────────────────────────────
  {
    id: 'us-unemployment', category: 'lagging', region: 'US', label: '失業率', unit: '%',
    source: fred('UNRATE', 'month'), transform: 'level', risingIsBullish: false,
    up: '失業率升，景氣轉弱獲得確認，偏利空', down: '勞動市場穩健，偏利多',
  },
  {
    id: 'us-cpi', category: 'lagging', region: 'US', label: 'CPI 年增率', unit: '%',
    source: fred('CPIAUCSL', 'month'), transform: 'yoy', risingIsBullish: false,
    up: '通膨升溫，Fed 偏鷹，估值承壓，科技股最敏感', down: '通膨降溫，降息預期升，偏利多',
  },
  {
    id: 'us-fed-funds', category: 'lagging', region: 'US', label: '聯邦基金利率', unit: '%',
    source: fred('FEDFUNDS', 'month'), transform: 'level', risingIsBullish: false,
    up: '資金成本上升，不利成長股評價', down: '進入寬鬆循環，利於評價',
  },
]

export const FRED_CSV_URL = 'https://fred.stlouisfed.org/graph/fredgraph.csv'
export const NDC_DATASET_URL = 'https://data.gov.tw/api/v2/rest/dataset/6099'
