export type QuoteKind = 'metal' | 'fx' | 'benchmark';

export interface TickerSpec {
  /** TradingView ticker, e.g. "TVC:GOLD" */
  tv: string;
  kind: QuoteKind;
  /** Currency the quote is denominated in */
  currency: string;
  /** Unit the quote is denominated in, for display and conversion */
  unit: 'oz' | '10g' | 'kg' | 'g' | 'ratio';
  label: string;
  /** True when TradingView reports this feed as delayed rather than real-time */
  delayed?: boolean;
  /** True when TradingView only serves historical bars over WebSocket, not scanner quotes */
  historyOnly?: boolean;
}

/**
 * The set of tickers this service will proxy. Requests for anything outside this
 * map are rejected, so the endpoint cannot be used as a general TradingView proxy.
 */
export const TICKERS: Record<string, TickerSpec> = {
  'TVC:GOLD': { tv: 'TVC:GOLD', kind: 'metal', currency: 'USD', unit: 'oz', label: 'Gold Spot' },
  'TVC:SILVER': {
    tv: 'TVC:SILVER',
    kind: 'metal',
    currency: 'USD',
    unit: 'oz',
    label: 'Silver Spot',
  },
  'TVC:PLATINUM': {
    tv: 'TVC:PLATINUM',
    kind: 'metal',
    currency: 'USD',
    unit: 'oz',
    label: 'Platinum Spot',
  },
  'TVC:PALLADIUM': {
    tv: 'TVC:PALLADIUM',
    kind: 'metal',
    currency: 'USD',
    unit: 'oz',
    label: 'Palladium Spot',
  },

  'MCX:GOLD1!': {
    tv: 'MCX:GOLD1!',
    kind: 'benchmark',
    currency: 'INR',
    unit: '10g',
    label: 'Gold MCX Futures',
  },
  'MCX:SILVER1!': {
    tv: 'MCX:SILVER1!',
    kind: 'benchmark',
    currency: 'INR',
    unit: 'kg',
    label: 'Silver MCX Futures',
  },
  'COMEX:GC1!': {
    tv: 'COMEX:GC1!',
    kind: 'benchmark',
    currency: 'USD',
    unit: 'oz',
    label: 'Gold COMEX Futures',
    delayed: true,
  },
  'COMEX:SI1!': {
    tv: 'COMEX:SI1!',
    kind: 'benchmark',
    currency: 'USD',
    unit: 'oz',
    label: 'Silver COMEX Futures',
    delayed: true,
  },
  'NYMEX:PL1!': {
    tv: 'NYMEX:PL1!',
    kind: 'benchmark',
    currency: 'USD',
    unit: 'oz',
    label: 'Platinum NYMEX Futures',
    delayed: true,
  },
  'NYMEX:PA1!': {
    tv: 'NYMEX:PA1!',
    kind: 'benchmark',
    currency: 'USD',
    unit: 'oz',
    label: 'Palladium NYMEX Futures',
    delayed: true,
  },
  'SHFE:AU1!': {
    tv: 'SHFE:AU1!',
    kind: 'benchmark',
    currency: 'CNY',
    unit: 'g',
    label: 'Gold SHFE Futures',
    delayed: true,
  },
  'SHFE:AG1!': {
    tv: 'SHFE:AG1!',
    kind: 'benchmark',
    currency: 'CNY',
    unit: 'kg',
    label: 'Silver SHFE Futures',
    delayed: true,
  },
  'TOCOM:TGD1!': {
    tv: 'TOCOM:TGD1!',
    kind: 'benchmark',
    currency: 'JPY',
    unit: 'g',
    label: 'Gold OSE/TOCOM Futures',
    delayed: true,
  },
  'TOCOM:TPL1!': {
    tv: 'TOCOM:TPL1!',
    kind: 'benchmark',
    currency: 'JPY',
    unit: 'g',
    label: 'Platinum OSE/TOCOM Futures',
    delayed: true,
  },

  'FX_IDC:XAUINRG': {
    tv: 'FX_IDC:XAUINRG',
    kind: 'metal',
    currency: 'INR',
    unit: 'g',
    label: 'Gold Spot (INR/g)',
    historyOnly: true,
  },
  'FX_IDC:XAGINRG': {
    tv: 'FX_IDC:XAGINRG',
    kind: 'metal',
    currency: 'INR',
    unit: 'g',
    label: 'Silver Spot (INR/g)',
    historyOnly: true,
  },
  'FX_IDC:XPTINRG': {
    tv: 'FX_IDC:XPTINRG',
    kind: 'metal',
    currency: 'INR',
    unit: 'g',
    label: 'Platinum Spot (INR/g)',
    historyOnly: true,
  },
  'FX_IDC:XPDINRG': {
    tv: 'FX_IDC:XPDINRG',
    kind: 'metal',
    currency: 'INR',
    unit: 'g',
    label: 'Palladium Spot (INR/g)',
    historyOnly: true,
  },
};

const FX_CURRENCIES = [
  'INR',
  'EUR',
  'GBP',
  'JPY',
  'CAD',
  'AUD',
  'AED',
  'CHF',
  'CNY',
  'RUB',
  'IDR',
  'ZAR',
] as const;

for (const currency of FX_CURRENCIES) {
  const tv = `FX_IDC:USD${currency}`;
  TICKERS[tv] = { tv, kind: 'fx', currency, unit: 'ratio', label: `USD/${currency}` };
}

/** Legacy Yahoo Finance tickers and bare metal names, kept so old clients keep working. */
const ALIASES: Record<string, string> = {
  'GC=F': 'TVC:GOLD',
  GOLD: 'TVC:GOLD',
  XAUUSD: 'TVC:GOLD',
  'SI=F': 'TVC:SILVER',
  SILVER: 'TVC:SILVER',
  XAGUSD: 'TVC:SILVER',
  'PL=F': 'TVC:PLATINUM',
  PLATINUM: 'TVC:PLATINUM',
  XPTUSD: 'TVC:PLATINUM',
  'PA=F': 'TVC:PALLADIUM',
  PALLADIUM: 'TVC:PALLADIUM',
  XPDUSD: 'TVC:PALLADIUM',
  XAUINRG: 'FX_IDC:XAUINRG',
  XAGINRG: 'FX_IDC:XAGINRG',
  XPTINRG: 'FX_IDC:XPTINRG',
  XPDINRG: 'FX_IDC:XPDINRG',
};

for (const currency of FX_CURRENCIES) {
  ALIASES[`${currency}=X`] = `FX_IDC:USD${currency}`;
  ALIASES[`USD${currency}`] = `FX_IDC:USD${currency}`;
}

/** Resolves a client-supplied symbol to an allowlisted ticker, or null if unknown. */
export function resolveTicker(symbol: string): string | null {
  const upper = symbol.trim().toUpperCase();
  if (TICKERS[upper]) return upper;
  const alias = ALIASES[upper];
  return alias && TICKERS[alias] ? alias : null;
}

/** Every ticker the hub polls upstream. One poll covers all clients. */
export const ALL_TICKERS = Object.values(TICKERS)
  .filter((t) => !t.historyOnly)
  .map((t) => t.tv);

export const DEFAULT_TICKERS = [
  'TVC:GOLD',
  'TVC:SILVER',
  'TVC:PLATINUM',
  'TVC:PALLADIUM',
  'FX_IDC:USDINR',
];
