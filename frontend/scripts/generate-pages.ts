#!/usr/bin/env tsx
// Post-build script — run after `vite build`. Writes static SEO landing pages
// into dist/ and generates sitemap.xml. Cloudflare Pages serves static files
// before the /* → /index.html SPA redirect, so these pages win the race.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(__dir, '../dist');
const DOMAIN = 'https://metalprices.online';
const BUILD_DATE = new Date().toISOString().slice(0, 10);

// ── Static fallback data (updated live from TradingView at build time) ───────

const SPOT: Record<Metal, number> = { gold: 3653.6, silver: 43.72, platinum: 1329.0, palladium: 892.99 };
const TROY_OZ_PER_GRAM = 1 / 31.1034768;
const GRAMS_PER_TROY_OZ = 31.1034768;
type Metal = 'gold' | 'silver' | 'platinum' | 'palladium';
const METALS: Metal[] = ['gold', 'silver', 'platinum', 'palladium'];

const METAL_LABEL: Record<Metal, string> = {
  gold: 'Gold', silver: 'Silver', platinum: 'Platinum', palladium: 'Palladium',
};
const METAL_SYMBOL: Record<Metal, string> = {
  gold: 'XAU', silver: 'XAG', platinum: 'XPT', palladium: 'XPD',
};
const METAL_COLOR: Record<Metal, string> = {
  gold: '#F59E0B', silver: '#9CA3AF', platinum: '#38BDF8', palladium: '#A78BFA',
};

const PURITIES: Record<Metal, Array<{ label: string; value: number }>> = {
  gold: [
    { label: '24K (99.9% Fine)', value: 0.999 },
    { label: '22K (91.6% Crown)', value: 0.916 },
    { label: '18K (75.0%)', value: 0.75 },
    { label: '14K (58.3%)', value: 0.583 },
    { label: '10K (41.7%)', value: 0.417 },
  ],
  silver: [
    { label: 'Fine Silver (99.9%)', value: 0.999 },
    { label: 'Britannia (95.8%)', value: 0.958 },
    { label: 'Sterling (92.5%)', value: 0.925 },
    { label: 'Coin Silver (90.0%)', value: 0.9 },
  ],
  platinum: [
    { label: 'Fine Platinum (99.9%)', value: 0.999 },
    { label: 'Platinum 950 (95.0%)', value: 0.95 },
    { label: 'Platinum 900 (90.0%)', value: 0.9 },
  ],
  palladium: [
    { label: 'Fine Palladium (99.9%)', value: 0.999 },
    { label: 'Palladium 950 (95.0%)', value: 0.95 },
  ],
};

interface Country {
  code: string;
  slug: string;
  name: string;
  currency: string;
  symbol: string;
  flag: string;
  rate: number;
  displayUnit: 'oz' | 'g';
  displayUnitLabel: string;
  unitMultiplier: number; // oz → displayUnit
  associationName: string;
  taxes: Record<Metal, { importDuty: number; vatGst: number }>;
  taxNote: string;
}

const COUNTRIES: Country[] = [
  {
    code: 'IN', slug: 'india', name: 'India', currency: 'INR', symbol: '₹', flag: '🇮🇳',
    rate: 92.98, displayUnit: 'g', displayUnitLabel: 'gram', unitMultiplier: TROY_OZ_PER_GRAM,
    associationName: 'IBJA / MCX Bullion',
    taxes: {
      gold:      { importDuty: 15.0, vatGst: 3.0  },
      silver:    { importDuty: 15.0, vatGst: 3.0  },
      platinum:  { importDuty: 15.4, vatGst: 18.0 },
      palladium: { importDuty: 15.0, vatGst: 18.0 },
    },
    taxNote: 'Indian bullion association rates for gold and silver track MCX futures plus IBJA premium (before 3% GST). Platinum and palladium track international spot plus Indian customs duty and 18% GST.',
  },
  {
    code: 'AE', slug: 'united-arab-emirates', name: 'United Arab Emirates', currency: 'AED', symbol: 'د.إ', flag: '🇦🇪',
    rate: 3.67, displayUnit: 'g', displayUnitLabel: 'gram', unitMultiplier: TROY_OZ_PER_GRAM,
    associationName: 'Dubai Gold & Jewellery Group (DGJG)',
    taxes: {
      gold:      { importDuty: 5, vatGst: 5 },
      silver:    { importDuty: 5, vatGst: 5 },
      platinum:  { importDuty: 5, vatGst: 5 },
      palladium: { importDuty: 5, vatGst: 5 },
    },
    taxNote: 'Dubai Gold & Jewellery Group (DGJG) 24K/999 investment bullion is 0% duty and 0% VAT; retail jewellery carries 5% VAT and applicable customs duty.',
  },
  {
    code: 'US', slug: 'united-states', name: 'United States', currency: 'USD', symbol: '$', flag: '🇺🇸',
    rate: 1.0, displayUnit: 'g', displayUnitLabel: 'gram', unitMultiplier: TROY_OZ_PER_GRAM,
    associationName: 'COMEX / NYMEX (CME Group)',
    taxes: {
      gold:      { importDuty: 0, vatGst: 6 },
      silver:    { importDuty: 0, vatGst: 6 },
      platinum:  { importDuty: 0, vatGst: 6 },
      palladium: { importDuty: 0, vatGst: 6 },
    },
    taxNote: 'US benchmarks track COMEX/NYMEX futures in USD with zero federal import duty. Sales tax (shown at an illustrative 6%) varies by state — many states exempt investment-grade bullion.',
  },
  {
    code: 'GB', slug: 'united-kingdom', name: 'United Kingdom', currency: 'GBP', symbol: '£', flag: '🇬🇧',
    rate: 0.78, displayUnit: 'g', displayUnitLabel: 'gram', unitMultiplier: TROY_OZ_PER_GRAM,
    associationName: 'London Bullion Market Association (LBMA)',
    taxes: {
      gold:      { importDuty: 0, vatGst: 20 },
      silver:    { importDuty: 0, vatGst: 20 },
      platinum:  { importDuty: 0, vatGst: 20 },
      palladium: { importDuty: 0, vatGst: 20 },
    },
    taxNote: 'The UK tracks LBMA GBP wholesale spot and charges 20% VAT on silver, platinum, and palladium. Investment gold coins and bars meeting HMRC criteria are VAT-exempt (0%).',
  },
  {
    code: 'DE', slug: 'germany', name: 'Germany', currency: 'EUR', symbol: '€', flag: '🇩🇪',
    rate: 0.92, displayUnit: 'g', displayUnitLabel: 'gram', unitMultiplier: TROY_OZ_PER_GRAM,
    associationName: 'LBMA Euro / Frankfurt Bullion',
    taxes: {
      gold:      { importDuty: 0, vatGst: 19 },
      silver:    { importDuty: 0, vatGst: 19 },
      platinum:  { importDuty: 0, vatGst: 19 },
      palladium: { importDuty: 0, vatGst: 19 },
    },
    taxNote: 'Germany tracks LBMA EUR spot and charges 19% VAT on silver, platinum, and palladium. EU investment gold of 99.5%+ purity is VAT-exempt under EU Directive 1998/80/EC.',
  },
  {
    code: 'CA', slug: 'canada', name: 'Canada', currency: 'CAD', symbol: 'C$', flag: '🇨🇦',
    rate: 1.36, displayUnit: 'g', displayUnitLabel: 'gram', unitMultiplier: TROY_OZ_PER_GRAM,
    associationName: 'Royal Canadian Mint / Canadian Bullion',
    taxes: {
      gold:      { importDuty: 0, vatGst: 0 },
      silver:    { importDuty: 0, vatGst: 0 },
      platinum:  { importDuty: 0, vatGst: 0 },
      palladium: { importDuty: 0, vatGst: 0 },
    },
    taxNote: 'Canada exempts ≥99.5% investment-grade precious metals from GST/HST with no import duties — one of the most tax-efficient bullion markets globally.',
  },
  {
    code: 'AU', slug: 'australia', name: 'Australia', currency: 'AUD', symbol: 'A$', flag: '🇦🇺',
    rate: 1.5, displayUnit: 'g', displayUnitLabel: 'gram', unitMultiplier: TROY_OZ_PER_GRAM,
    associationName: 'Perth Mint / ABC Bullion',
    taxes: {
      gold:      { importDuty: 0, vatGst: 0 },
      silver:    { importDuty: 0, vatGst: 0 },
      platinum:  { importDuty: 0, vatGst: 0 },
      palladium: { importDuty: 0, vatGst: 0 },
    },
    taxNote: 'Australia exempts investment-grade precious metals from GST and import duties. The Perth Mint is one of the world\'s largest gold refineries.',
  },
  {
    code: 'JP', slug: 'japan', name: 'Japan', currency: 'JPY', symbol: '¥', flag: '🇯🇵',
    rate: 159.5, displayUnit: 'g', displayUnitLabel: 'gram', unitMultiplier: TROY_OZ_PER_GRAM,
    associationName: 'Osaka Exchange / TOCOM (JPX)',
    taxes: {
      gold:      { importDuty: 0, vatGst: 10 },
      silver:    { importDuty: 0, vatGst: 10 },
      platinum:  { importDuty: 0, vatGst: 10 },
      palladium: { importDuty: 0, vatGst: 10 },
    },
    taxNote: 'Japan charges 10% consumption tax on precious metals with no import duty. Gold and platinum track Osaka Exchange (TOCOM) JPY/g contracts.',
  },
  {
    code: 'CH', slug: 'switzerland', name: 'Switzerland', currency: 'CHF', symbol: 'CHF', flag: '🇨🇭',
    rate: 0.9, displayUnit: 'g', displayUnitLabel: 'gram', unitMultiplier: TROY_OZ_PER_GRAM,
    associationName: 'Zurich Bullion / LBMA CHF',
    taxes: {
      gold:      { importDuty: 0, vatGst: 8.1 },
      silver:    { importDuty: 0, vatGst: 8.1 },
      platinum:  { importDuty: 0, vatGst: 8.1 },
      palladium: { importDuty: 0, vatGst: 8.1 },
    },
    taxNote: 'Switzerland charges 8.1% VAT on silver, platinum, and palladium (investment gold is VAT-exempt) with no import duty.',
  },
  {
    code: 'CN', slug: 'china', name: 'China', currency: 'CNY', symbol: '元', flag: '🇨🇳',
    rate: 6.65, displayUnit: 'g', displayUnitLabel: 'gram', unitMultiplier: TROY_OZ_PER_GRAM,
    associationName: 'Shanghai Gold & Futures Exchange (SGE / SHFE)',
    taxes: {
      gold:      { importDuty: 0, vatGst: 13 },
      silver:    { importDuty: 0, vatGst: 13 },
      platinum:  { importDuty: 0, vatGst: 13 },
      palladium: { importDuty: 0, vatGst: 13 },
    },
    taxNote: 'China benchmarks against the Shanghai Gold Exchange (SGE) and SHFE. Investment gold on SGE/SHFE is VAT-exempt; silver and industrial metals carry 13% VAT.',
  },
  {
    code: 'RU', slug: 'russia', name: 'Russia', currency: 'RUB', symbol: '₽', flag: '🇷🇺',
    rate: 82.1, displayUnit: 'g', displayUnitLabel: 'gram', unitMultiplier: TROY_OZ_PER_GRAM,
    associationName: 'Moscow Exchange (MOEX) / CBR',
    taxes: {
      gold:      { importDuty: 0, vatGst: 20 },
      silver:    { importDuty: 0, vatGst: 20 },
      platinum:  { importDuty: 0, vatGst: 20 },
      palladium: { importDuty: 0, vatGst: 20 },
    },
    taxNote: 'Russia benchmarks against MOEX/CBR RUB parity (0% import duty; investment gold bars for individuals are VAT-exempt, while other retail metals carry 20% VAT).',
  },
  {
    code: 'ID', slug: 'indonesia', name: 'Indonesia', currency: 'IDR', symbol: 'Rp', flag: '🇮🇩',
    rate: 18375.0, displayUnit: 'g', displayUnitLabel: 'gram', unitMultiplier: TROY_OZ_PER_GRAM,
    associationName: 'Antam (Logam Mulia) / ICDX',
    taxes: {
      gold:      { importDuty: 7.5, vatGst: 11 },
      silver:    { importDuty: 7.5, vatGst: 11 },
      platinum:  { importDuty: 7.5, vatGst: 11 },
      palladium: { importDuty: 7.5, vatGst: 11 },
    },
    taxNote: 'Indonesia prices track USD/IDR plus a 7.5% domestic refining/import basis and 11% VAT. Antam (PT Aneka Tambang) is the benchmark domestic producer.',
  },
  {
    code: 'ZA', slug: 'south-africa', name: 'South Africa', currency: 'ZAR', symbol: 'R', flag: '🇿🇦',
    rate: 17.36, displayUnit: 'g', displayUnitLabel: 'gram', unitMultiplier: TROY_OZ_PER_GRAM,
    associationName: 'Rand Refinery / JSE Bullion',
    taxes: {
      gold:      { importDuty: 0, vatGst: 15 },
      silver:    { importDuty: 0, vatGst: 15 },
      platinum:  { importDuty: 0, vatGst: 15 },
      palladium: { importDuty: 0, vatGst: 15 },
    },
    taxNote: 'South Africa aligns with Rand Refinery USD/ZAR spot (0% import duty; legal-tender Krugerrands are 0% VAT, while bullion bars carry 15% VAT).',
  },
];

// Live local exchange overrides fetched from TradingView at build time (per gram in local currency).
const EXCHANGE_GRAM_OVERRIDES: Partial<Record<string, Partial<Record<Metal, number>>>> = {};

async function loadLiveMarketRates(): Promise<void> {
  const tickers = [
    'TVC:GOLD', 'TVC:SILVER', 'TVC:PLATINUM', 'TVC:PALLADIUM',
    'FX_IDC:USDINR', 'FX_IDC:USDEUR', 'FX_IDC:USDGBP', 'FX_IDC:USDJPY',
    'FX_IDC:USDCAD', 'FX_IDC:USDAUD', 'FX_IDC:USDAED', 'FX_IDC:USDCHF',
    'FX_IDC:USDCNY', 'FX_IDC:USDRUB', 'FX_IDC:USDIDR', 'FX_IDC:USDZAR',
    'MCX:GOLD1!', 'MCX:SILVER1!', 'COMEX:GC1!', 'COMEX:SI1!',
    'NYMEX:PL1!', 'NYMEX:PA1!', 'SHFE:AU1!', 'SHFE:AG1!',
    'TOCOM:TGD1!', 'TOCOM:TPL1!',
  ];

  try {
    const res = await fetch('https://scanner.tradingview.com/global/scan', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      },
      body: JSON.stringify({ symbols: { tickers }, columns: ['close'] }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return;
    const body = (await res.json()) as { data?: Array<{ s: string; d: (number | null)[] }> };
    const quotes = new Map<string, number>();
    for (const item of body.data ?? []) {
      const price = Number(item?.d?.[0]);
      if (item?.s && Number.isFinite(price) && price > 0) quotes.set(item.s, price);
    }

    if (quotes.has('TVC:GOLD')) SPOT.gold = quotes.get('TVC:GOLD')!;
    if (quotes.has('TVC:SILVER')) SPOT.silver = quotes.get('TVC:SILVER')!;
    if (quotes.has('TVC:PLATINUM')) SPOT.platinum = quotes.get('TVC:PLATINUM')!;
    if (quotes.has('TVC:PALLADIUM')) SPOT.palladium = quotes.get('TVC:PALLADIUM')!;

    for (const c of COUNTRIES) {
      if (c.currency !== 'USD') {
        const fx = quotes.get(`FX_IDC:USD${c.currency}`);
        if (fx) c.rate = fx;
      }
    }

    if (quotes.has('MCX:GOLD1!')) {
      EXCHANGE_GRAM_OVERRIDES.IN = { ...EXCHANGE_GRAM_OVERRIDES.IN, gold: (quotes.get('MCX:GOLD1!')! / 10) * 1.0022 };
    }
    if (quotes.has('MCX:SILVER1!')) {
      EXCHANGE_GRAM_OVERRIDES.IN = { ...EXCHANGE_GRAM_OVERRIDES.IN, silver: (quotes.get('MCX:SILVER1!')! / 1000) * 1.0037 };
    }
    if (quotes.has('COMEX:GC1!')) {
      EXCHANGE_GRAM_OVERRIDES.US = { ...EXCHANGE_GRAM_OVERRIDES.US, gold: quotes.get('COMEX:GC1!')! / GRAMS_PER_TROY_OZ };
    }
    if (quotes.has('COMEX:SI1!')) {
      EXCHANGE_GRAM_OVERRIDES.US = { ...EXCHANGE_GRAM_OVERRIDES.US, silver: quotes.get('COMEX:SI1!')! / GRAMS_PER_TROY_OZ };
    }
    if (quotes.has('NYMEX:PL1!')) {
      EXCHANGE_GRAM_OVERRIDES.US = { ...EXCHANGE_GRAM_OVERRIDES.US, platinum: quotes.get('NYMEX:PL1!')! / GRAMS_PER_TROY_OZ };
    }
    if (quotes.has('NYMEX:PA1!')) {
      EXCHANGE_GRAM_OVERRIDES.US = { ...EXCHANGE_GRAM_OVERRIDES.US, palladium: quotes.get('NYMEX:PA1!')! / GRAMS_PER_TROY_OZ };
    }
    if (quotes.has('SHFE:AU1!')) {
      EXCHANGE_GRAM_OVERRIDES.CN = { ...EXCHANGE_GRAM_OVERRIDES.CN, gold: quotes.get('SHFE:AU1!')! };
    }
    if (quotes.has('SHFE:AG1!')) {
      EXCHANGE_GRAM_OVERRIDES.CN = { ...EXCHANGE_GRAM_OVERRIDES.CN, silver: quotes.get('SHFE:AG1!')! / 1000 };
    }
    if (quotes.has('TOCOM:TGD1!')) {
      EXCHANGE_GRAM_OVERRIDES.JP = { ...EXCHANGE_GRAM_OVERRIDES.JP, gold: quotes.get('TOCOM:TGD1!')! };
    }
    if (quotes.has('TOCOM:TPL1!')) {
      EXCHANGE_GRAM_OVERRIDES.JP = { ...EXCHANGE_GRAM_OVERRIDES.JP, platinum: quotes.get('TOCOM:TPL1!')! };
    }

    console.log(`✓ Synced live TradingView quotes for static pages (Gold $${SPOT.gold.toFixed(2)}/oz)`);
  } catch {
    console.warn('⚠ Could not fetch live TradingView quotes during build — using fallback rates.');
  }
}

// ── Price calculation ─────────────────────────────────────────────────────────

interface PriceBreakdown {
  spotUSD: number;
  spotLocal: number;
  spotPerUnit: number;
  importDutyAmt: number;
  vatAmt: number;
  totalPerUnit: number;
  importDutyPct: number;
  vatGstPct: number;
  associationExVatPerUnit: number;
}

function calcPrice(country: Country, metal: Metal): PriceBreakdown {
  const { importDuty, vatGst } = country.taxes[metal];
  const spotUSD = SPOT[metal];
  const spotLocal = spotUSD * country.rate;
  const spotPerUnit = spotLocal * country.unitMultiplier;
  const importDutyAmt = spotPerUnit * (importDuty / 100);
  const vatBase = spotPerUnit + importDutyAmt;
  const vatAmt = vatBase * (vatGst / 100);
  const exchangeGram = EXCHANGE_GRAM_OVERRIDES[country.code]?.[metal];
  const associationExVatPerUnit = exchangeGram !== undefined
    ? (country.code === 'CN' && metal === 'silver' ? exchangeGram / 1.13 : exchangeGram) * (country.unitMultiplier * GRAMS_PER_TROY_OZ)
    : spotPerUnit + importDutyAmt;
  const totalPerUnit = exchangeGram !== undefined
    ? associationExVatPerUnit * (1 + vatGst / 100)
    : spotPerUnit + importDutyAmt + vatAmt;

  return {
    spotUSD,
    spotLocal,
    spotPerUnit,
    importDutyAmt,
    vatAmt,
    totalPerUnit,
    importDutyPct: importDuty,
    vatGstPct: vatGst,
    associationExVatPerUnit,
  };
}

// ── Formatters ────────────────────────────────────────────────────────────────

function fmt(value: number, currency: string): string {
  const decimals = ['JPY', 'IDR', 'RUB'].includes(currency) ? 0 : 2;
  return value.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

// ── Shared inline CSS ─────────────────────────────────────────────────────────

const SHARED_CSS = `
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    background: #09090f;
    color: #e2e8f0;
    line-height: 1.6;
  }
  a { color: #60a5fa; text-decoration: none; }
  a:hover { text-decoration: underline; }
  .wrapper { max-width: 860px; margin: 0 auto; padding: 0 20px 60px; }
  nav.breadcrumb {
    padding: 16px 0 8px;
    font-size: 13px;
    color: #64748b;
  }
  nav.breadcrumb a { color: #64748b; }
  nav.breadcrumb a:hover { color: #94a3b8; }
  nav.breadcrumb span { margin: 0 6px; }
  header.page-header {
    padding: 32px 0 24px;
    border-bottom: 1px solid #1e293b;
    margin-bottom: 32px;
  }
  header.page-header h1 {
    font-size: clamp(22px, 4vw, 32px);
    font-weight: 700;
    letter-spacing: -0.5px;
    margin-bottom: 8px;
  }
  header.page-header .subtitle {
    font-size: 14px;
    color: #64748b;
  }
  .price-highlight {
    background: #0f172a;
    border: 1px solid #1e293b;
    border-radius: 12px;
    padding: 24px 28px;
    margin-bottom: 24px;
  }
  .price-highlight .label { font-size: 12px; text-transform: uppercase; letter-spacing: 1px; color: #64748b; margin-bottom: 6px; }
  .price-highlight .amount { font-size: clamp(28px, 5vw, 40px); font-weight: 700; }
  .price-highlight .per { font-size: 15px; color: #94a3b8; margin-left: 4px; }
  .price-highlight .spot-note { font-size: 12px; color: #475569; margin-top: 6px; }
  .breakdown {
    background: #0f172a;
    border: 1px solid #1e293b;
    border-radius: 12px;
    overflow: hidden;
    margin-bottom: 24px;
  }
  .breakdown h2 { font-size: 15px; font-weight: 600; padding: 16px 20px; border-bottom: 1px solid #1e293b; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.5px; }
  .breakdown table { width: 100%; border-collapse: collapse; }
  .breakdown td { padding: 12px 20px; font-size: 14px; border-bottom: 1px solid #1e293b; }
  .breakdown tr:last-child td { border-bottom: none; }
  .breakdown td:last-child { text-align: right; font-variant-numeric: tabular-nums; }
  .breakdown tr.total td { font-weight: 700; font-size: 16px; background: #111827; }
  .breakdown tr.total td:last-child { color: #10b981; }
  .tax-note {
    background: #0f172a;
    border: 1px solid #1e293b;
    border-left: 3px solid #3b82f6;
    border-radius: 0 8px 8px 0;
    padding: 14px 18px;
    font-size: 14px;
    color: #94a3b8;
    margin-bottom: 32px;
  }
  .nav-section { margin-bottom: 32px; }
  .nav-section h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.5px; color: #475569; margin-bottom: 12px; }
  .nav-pills { display: flex; flex-wrap: wrap; gap: 8px; }
  .pill {
    display: inline-block;
    padding: 6px 14px;
    border-radius: 20px;
    font-size: 13px;
    border: 1px solid #1e293b;
    color: #94a3b8;
    transition: border-color 0.15s, color 0.15s;
  }
  .pill:hover { border-color: #3b82f6; color: #60a5fa; text-decoration: none; }
  .pill.active { border-color: var(--metal-color, #F59E0B); color: var(--metal-color, #F59E0B); }
  .cta-box {
    background: linear-gradient(135deg, #1e3a5f 0%, #0f172a 100%);
    border: 1px solid #2563eb44;
    border-radius: 12px;
    padding: 28px;
    text-align: center;
    margin-bottom: 32px;
  }
  .cta-box h2 { font-size: 18px; margin-bottom: 8px; }
  .cta-box p { font-size: 14px; color: #94a3b8; margin-bottom: 20px; }
  .cta-btn {
    display: inline-block;
    padding: 12px 32px;
    background: #2563eb;
    color: #fff;
    border-radius: 8px;
    font-size: 14px;
    font-weight: 600;
    transition: background 0.15s;
  }
  .cta-btn:hover { background: #1d4ed8; text-decoration: none; }
  .country-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 10px; margin-bottom: 32px; }
  .country-card {
    background: #0f172a;
    border: 1px solid #1e293b;
    border-radius: 10px;
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .country-card .flag { font-size: 22px; }
  .country-card .country-name { font-size: 13px; font-weight: 600; }
  .country-card .country-price { font-size: 12px; color: #64748b; font-variant-numeric: tabular-nums; }
  footer.page-footer {
    border-top: 1px solid #1e293b;
    padding: 24px 0 0;
    font-size: 12px;
    color: #475569;
    display: flex;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
  }
`;

// ── Page builder helpers ──────────────────────────────────────────────────────

function head(title: string, description: string, canonicalPath: string, jsonLd: object[]): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<title>${title}</title>
<meta name="description" content="${description}">
<meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large">
<link rel="canonical" href="${DOMAIN}${canonicalPath}">
<meta property="og:type" content="website">
<meta property="og:url" content="${DOMAIN}${canonicalPath}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:image" content="${DOMAIN}/og-image.png">
<meta property="og:site_name" content="MetalPrices.online">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapeHtml(title)}">
<meta name="twitter:description" content="${escapeHtml(description)}">
<meta name="twitter:image" content="${DOMAIN}/og-image.png">
${jsonLd.map(ld => `<script type="application/ld+json">${JSON.stringify(ld, null, 2)}</script>`).join('\n')}
<style>${SHARED_CSS}</style>
</head>
<body>`;
}

function siteHeader(): string {
  return `<div style="background:#0a0a0f;border-bottom:1px solid #1e293b;padding:14px 20px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
  <a href="${DOMAIN}" style="color:#e2e8f0;font-weight:700;font-size:16px;text-decoration:none;">MetalPrices.Online</a>
  <nav style="display:flex;gap:6px;align-items:center;">
    <a href="${DOMAIN}/" style="color:#94a3b8;text-decoration:none;font-size:13px;font-weight:600;padding:6px 12px;border-radius:6px;background:rgba(255,255,255,0.06);">Home</a>
    <a href="${DOMAIN}/news/" style="color:#94a3b8;text-decoration:none;font-size:13px;font-weight:600;padding:6px 12px;border-radius:6px;">News</a>
    <a href="${DOMAIN}/tips/" style="color:#94a3b8;text-decoration:none;font-size:13px;font-weight:600;padding:6px 12px;border-radius:6px;">Tips</a>
  </nav>
</div>`;
}

function crossLinks(currentCountry?: Country, currentMetal?: Metal): string {
  const links: string[] = [];
  // Link to a few other popular country+metal combos
  const popularSlugs = ['india', 'united-states', 'united-arab-emirates', 'united-kingdom', 'germany'];
  for (const slug of popularSlugs) {
    const c = COUNTRIES.find(co => co.slug === slug);
    if (!c || (c.slug === currentCountry?.slug && !currentMetal)) continue;
    for (const m of METALS) {
      if (c.slug === currentCountry?.slug && m === currentMetal) continue;
      links.push(`<a href="${DOMAIN}/${c.slug}/${m}/" style="color:#60a5fa;text-decoration:none;font-size:12px;">${c.flag} ${METAL_LABEL[m]} in ${c.name}</a>`);
    }
  }
  if (links.length === 0) return '';
  return `<div style="margin-top:28px;padding-top:20px;border-top:1px solid #1e293b;">
    <h3 style="font-size:14px;color:#94a3b8;margin-bottom:10px;">Explore More Prices</h3>
    <div style="display:flex;flex-wrap:wrap;gap:8px 16px;">${links.slice(0, 16).join('')}</div>
  </div>`;
}

function foot(): string {
  return `<footer class="page-footer">
  <span>© 2026 MetalPrices.Online — Prices are indicative, updated at build time. For live rates use the <a href="${DOMAIN}">main app</a>.</span>
  <span>Data sourced from TradingView market feeds.</span>
</footer>`;
}

// ── Metal+Country page (SPA shell) ───────────────────────────────────────────

function buildMetalPage(country: Country, metal: Metal): string {
  const p = calcPrice(country, metal);
  const metalLabel = METAL_LABEL[metal];
  const metalSym = METAL_SYMBOL[metal];
  const unitLabel = country.displayUnitLabel;
  const sym = country.symbol;

  const title = `${metalLabel} Price in ${country.name} Today — Live Rate & Tax Calculator | MetalPrices.Online`;
  const description = `${country.flag} Live ${metalLabel.toLowerCase()} rate in ${country.name} (${country.associationName}): ${sym}${fmt(p.associationExVatPerUnit, country.currency)}/${unitLabel} excl. tax (${sym}${fmt(p.totalPerUnit, country.currency)}/${unitLabel} incl. ${p.vatGstPct}% VAT/GST). Purity table & calculator.`;
  const canonicalPath = `/${country.slug}/${metal}/`;

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: DOMAIN },
      { '@type': 'ListItem', position: 2, name: country.name, item: `${DOMAIN}/${country.slug}/` },
      { '@type': 'ListItem', position: 3, name: metalLabel, item: `${DOMAIN}${canonicalPath}` },
    ],
  };

  const financialLd = {
    '@context': 'https://schema.org',
    '@type': 'FinancialProduct',
    name: `${metalLabel} Spot Price in ${country.name}`,
    description: `Live ${metalLabel.toLowerCase()} (${metalSym}) rate in ${country.currency} per ${unitLabel} with ${country.name} import duty and VAT breakdown`,
    url: `${DOMAIN}${canonicalPath}`,
    provider: { '@type': 'Organization', name: 'MetalPrices.Online', url: DOMAIN },
  };

  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [
      {
        '@type': 'Question',
        name: `What is the ${metalLabel.toLowerCase()} price per ${unitLabel} in ${country.name} today?`,
        acceptedAnswer: {
          '@type': 'Answer',
          text: `The ${country.associationName} ${metalLabel.toLowerCase()} reference rate in ${country.name} is ${sym}${fmt(p.associationExVatPerUnit, country.currency)} per ${unitLabel} before VAT/GST, or ${sym}${fmt(p.totalPerUnit, country.currency)} per ${unitLabel} including ${p.vatGstPct}% VAT/GST (as of ${BUILD_DATE}).`,
        },
      },
      {
        '@type': 'Question',
        name: `What are the import duty and VAT/GST rates on ${metalLabel.toLowerCase()} in ${country.name}?`,
        acceptedAnswer: {
          '@type': 'Answer',
          text: `${country.name} lists ${p.importDutyPct}% import duty and ${p.vatGstPct}% VAT/GST on ${metalLabel.toLowerCase()}. ${country.taxNote}`,
        },
      },
    ],
  };

  const purityRows = PURITIES[metal]
    .map((pur) => {
      const exVat = p.associationExVatPerUnit * pur.value;
      const incVat = exVat * (1 + p.vatGstPct / 100);
      return `<tr><td>${pur.label}</td><td>${sym}${fmt(exVat, country.currency)}</td><td>${sym}${fmt(incVat, country.currency)}</td></tr>`;
    })
    .join('\n          ');

  const otherMetals = METALS.filter(m => m !== metal)
    .map(m => `<li><a href="/${country.slug}/${m}/">${METAL_LABEL[m]} Price in ${country.name}</a></li>`)
    .join('\n          ');
  const otherCountries = COUNTRIES.filter(c => c.slug !== country.slug).slice(0, 6)
    .map(c => {
      const cp = calcPrice(c, metal);
      return `<li><a href="/${c.slug}/${metal}/">${c.flag} ${metalLabel} in ${c.name} — ${c.symbol}${fmt(cp.associationExVatPerUnit, c.currency)}/${c.displayUnitLabel}</a></li>`;
    })
    .join('\n          ');

  const noscriptContent = `
      <div style="font-family: Arial, sans-serif; max-width: 900px; margin: 0 auto; padding: 20px;">
        <p><a href="/">Home</a> &rsaquo; <a href="/${country.slug}/">${country.name}</a> &rsaquo; ${metalLabel}</p>
        <h1>${metalLabel} Price in ${country.name} Today</h1>
        <p>
          ${country.flag} Live ${metalLabel.toLowerCase()} (${metalSym}) rate in ${country.currency} per ${unitLabel},
          benchmarked to <strong>${country.associationName}</strong> with ${country.name} import duty and tax breakdown.
        </p>

        <h2>${metalLabel} Price Breakdown (${country.currency} per ${unitLabel})</h2>
        <ul>
          <li>International Spot Price: $${fmt(p.spotUSD, 'USD')} per troy ounce</li>
          <li>Spot in ${country.currency}: ${sym}${fmt(p.spotPerUnit, country.currency)} per ${unitLabel}</li>
          <li>${country.associationName} Reference (excl. VAT/GST): <strong>${sym}${fmt(p.associationExVatPerUnit, country.currency)} per ${unitLabel}</strong></li>
          <li>Import Duty (${p.importDutyPct}%): +${sym}${fmt(p.importDutyAmt, country.currency)}</li>
          <li>VAT/GST (${p.vatGstPct}%): +${sym}${fmt(p.vatAmt, country.currency)}</li>
          <li><strong>Total Tax-Inclusive Price: ${sym}${fmt(p.totalPerUnit, country.currency)} per ${unitLabel}</strong></li>
        </ul>

        <h2>${metalLabel} Purity Prices in ${country.name} (per ${unitLabel})</h2>
        <table>
          <thead><tr><th>Fineness</th><th>Excl. VAT/GST</th><th>Incl. ${p.vatGstPct}% VAT/GST</th></tr></thead>
          <tbody>
            ${purityRows}
          </tbody>
        </table>

        <p>${country.taxNote}</p>

        <h2>Other Metals in ${country.name}</h2>
        <ul>
          ${otherMetals}
          <li><a href="/${country.slug}/">All Precious Metals in ${country.name}</a></li>
          ${country.code === 'IN' ? '<li><a href="/india-gold-jewellery-calculator/">India 22K / 24K Jewellery Making Charges &amp; GST Calculator</a></li>' : ''}
          ${country.code === 'IN' || country.code === 'AE' ? '<li><a href="/dubai-vs-india-gold/">Dubai vs India Gold Price &amp; Customs Duty Calculator</a></li>' : ''}
        </ul>

        <h2>${metalLabel} Price in Other Countries</h2>
        <ul>
          ${otherCountries}
        </ul>

        <p><a href="/">Back to MetalPrices.online — Live Precious Metal Prices</a></p>
      </div>`;

  return renderSpaShell({
    title,
    description,
    canonicalPath,
    jsonLd: [breadcrumbLd, financialLd, faqLd],
    noscriptContent,
  });
}

// ── Country overview page ─────────────────────────────────────────────────────

function buildCountryPage(country: Country): string {
  const canonicalPath = `/${country.slug}/`;
  const allPrices = METALS.map(m => ({ metal: m, p: calcPrice(country, m) }));

  const title = `Precious Metal Prices in ${country.name} Today | MetalPrices.Online`;
  const description = `Live gold, silver, platinum and palladium prices in ${country.name} (${country.currency}) including ${country.name} import duties and VAT. Updated ${BUILD_DATE}.`;

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: DOMAIN },
      { '@type': 'ListItem', position: 2, name: country.name, item: `${DOMAIN}${canonicalPath}` },
    ],
  };

  const cards = allPrices.map(({ metal, p }) => {
    const color = METAL_COLOR[metal];
    return `<a href="${DOMAIN}/${country.slug}/${metal}/" style="text-decoration:none;">
      <div class="country-card" style="border-color:${color}22;">
        <div class="flag" style="font-size:26px;">${METAL_LABEL[metal][0]}</div>
        <div class="country-name" style="color:${color}">${METAL_LABEL[metal]}</div>
        <div class="country-price">${country.symbol}${fmt(p.associationExVatPerUnit, country.currency)} / ${country.displayUnitLabel}</div>
        <div class="country-price" style="color:#94a3b8;">${country.associationName}</div>
      </div>
    </a>`;
  }).join('');

  const breakdown = allPrices.map(({ metal, p }) =>
    `<tr>
      <td><a href="${DOMAIN}/${country.slug}/${metal}/" style="color:${METAL_COLOR[metal]}">${METAL_LABEL[metal]}</a></td>
      <td>$${fmt(p.spotUSD, 'USD')}/oz</td>
      <td>${country.symbol}${fmt(p.spotPerUnit, country.currency)}</td>
      <td>${p.importDutyPct}%</td>
      <td>${p.vatGstPct}%</td>
      <td style="font-weight:600">${country.symbol}${fmt(p.totalPerUnit, country.currency)}</td>
    </tr>`
  ).join('');

  const countryLinks = COUNTRIES
    .filter(c => c.slug !== country.slug)
    .map(c => `<a href="${DOMAIN}/${c.slug}/" class="pill">${c.flag} ${c.name}</a>`)
    .join('');

  return `${head(title, description, canonicalPath, [breadcrumbLd])}
${siteHeader()}
<div class="wrapper">
  <nav class="breadcrumb" aria-label="breadcrumb">
    <a href="${DOMAIN}">Home</a><span>›</span>
    <span>${country.flag} ${country.name}</span>
  </nav>

  <header class="page-header">
    <h1>${country.flag} Precious Metal Prices in ${country.name} Today</h1>
    <p class="subtitle">Spot prices in ${country.currency} with ${country.name} import duty and VAT · ${BUILD_DATE}</p>
  </header>

  <div class="country-grid">${cards}</div>

  <div class="breakdown">
    <h2>Full Comparison — All Metals</h2>
    <table>
      <thead>
        <tr style="border-bottom:1px solid #1e293b">
          <td style="font-size:12px;color:#475569;padding:10px 20px">Metal</td>
          <td style="font-size:12px;color:#475569;padding:10px 20px">Spot (USD/oz)</td>
          <td style="font-size:12px;color:#475569;padding:10px 20px">In ${country.currency}/${country.displayUnitLabel}</td>
          <td style="font-size:12px;color:#475569;padding:10px 20px">Import Duty</td>
          <td style="font-size:12px;color:#475569;padding:10px 20px">VAT/GST</td>
          <td style="font-size:12px;color:#475569;padding:10px 20px">Total/${country.displayUnitLabel}</td>
        </tr>
      </thead>
      <tbody>${breakdown}</tbody>
    </table>
  </div>

  <div class="tax-note">ℹ️ ${country.taxNote}</div>

  <div class="cta-box">
    <h2>Live prices auto-detected for your location</h2>
    <p>The app detects your country via IP and shows duty-inclusive prices in your local currency — updated every minute from TradingView.</p>
    <a href="${DOMAIN}" class="cta-btn">Open Live Calculator →</a>
  </div>

  <div class="nav-section">
    <h2>Prices in other countries</h2>
    <div class="nav-pills">${countryLinks}</div>
  </div>

  ${crossLinks(country)}
  ${foot()}
</div>
</body></html>`;
}

// ── Sitemap ───────────────────────────────────────────────────────────────────

function buildSitemap(urls: Array<{ loc: string; lastmod?: string; priority: string; changefreq: string }>): string {
  const entries = urls.map(u => `
  <url>
    <loc>${u.loc}</loc>
    <lastmod>${u.lastmod ?? BUILD_DATE}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries}
</urlset>`;
}

// ── Write helpers ─────────────────────────────────────────────────────────────

function write(filePath: string, content: string) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

// ── SPA shell template ───────────────────────────────────────────────────────
// Metal+country pages are served as the built SPA with route-specific SEO tags.
// Cloudflare serves these static files, the SPA boots, and React Router renders
// the correct MetalPage component — identical experience to client-side nav.

const SPA_TEMPLATE = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ── News pages (SPA shell) ───────────────────────────────────────────────────

interface NewsSectionData {
  heading: string;
  paragraphs: string[];
}

interface NewsArticleData {
  id: string;
  slug: string;
  titleSlug: string;
  title: string;
  date: string;
  publishedAt: string;
  summary: string;
  intro: string;
  sections: NewsSectionData[];
  keyTakeaways: string[];
  chartSvg: string;
  prices?: { gold: number; silver: number; platinum: number; palladium: number };
  macro?: { dollarIndex: number; us10y: number; crude: number };
}

/** Curated further-reading links — mirrors REFERENCE_LINKS in src/data/news.ts. */
const NEWS_REFERENCE_LINKS: Array<{ label: string; href: string }> = [
  { label: 'US Dollar Index (DXY) live chart — TradingView', href: 'https://www.tradingview.com/symbols/TVC-DXY/' },
  { label: 'US 10-Year Treasury yield — TradingView', href: 'https://www.tradingview.com/symbols/TVC-US10Y/' },
  { label: 'WTI crude oil price — TradingView', href: 'https://www.tradingview.com/symbols/NYMEX-CL1!/' },
  { label: 'What moves the gold price? — World Gold Council', href: 'https://www.gold.org/goldhub/research/market-primer/drivers-of-gold' },
  { label: 'Federal Reserve: monetary policy & interest rates', href: 'https://www.federalreserve.gov/monetarypolicy.htm' },
];

function loadNewsArticles(): NewsArticleData[] {
  // One JSON file per article under src/data/news/, named by publish timestamp.
  const dir = path.resolve(__dir, '../src/data/news');
  let files: string[];
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  } catch {
    return []; // folder absent
  }
  const articles: NewsArticleData[] = [];
  for (const f of files) {
    try {
      articles.push(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
    } catch {
      // skip malformed file
    }
  }
  // Newest first by publish timestamp (fall back to date for legacy entries).
  return articles.sort((a, b) => (b.publishedAt ?? b.date).localeCompare(a.publishedAt ?? a.date));
}

const NEWS_ARTICLES = loadNewsArticles();

function newsDisplayDate(iso: string): string {
  return new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function newsArticlePath(a: NewsArticleData): string {
  return `/news/${a.date}/${a.titleSlug}/`;
}

/** Injects route-specific SEO meta, JSON-LD, and a crawlable noscript body into
 * the built SPA shell. React boots and hydrates over this identically. */
function renderSpaShell(opts: {
  title: string;
  description: string;
  canonicalPath: string;
  jsonLd: object[];
  noscriptContent: string;
}): string {
  const { title, description, canonicalPath, jsonLd, noscriptContent } = opts;
  let html = SPA_TEMPLATE;

  html = html.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(title)}</title>`);
  html = html.replace(/<meta name="title"[^>]*>/, `<meta name="title" content="${escapeHtml(title)}" />`);
  html = html.replace(/<meta\s+name="description"[\s\S]*?>/, `<meta name="description" content="${escapeHtml(description)}" />`);
  html = html.replace(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${DOMAIN}${canonicalPath}" />`);
  html = html.replace(/<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${DOMAIN}${canonicalPath}" />`);
  html = html.replace(/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${escapeHtml(title)}" />`);
  html = html.replace(/<meta\s+property="og:description"[\s\S]*?>/, `<meta property="og:description" content="${escapeHtml(description)}" />`);
  html = html.replace(/<meta name="twitter:url"[^>]*>/, `<meta name="twitter:url" content="${DOMAIN}${canonicalPath}" />`);
  html = html.replace(/<meta name="twitter:title"[^>]*>/, `<meta name="twitter:title" content="${escapeHtml(title)}" />`);
  html = html.replace(/<meta\s+name="twitter:description"[\s\S]*?>/, `<meta name="twitter:description" content="${escapeHtml(description)}" />`);

  html = html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, '');
  const jsonLdBlock = jsonLd
    .map((ld) => `<script type="application/ld+json">${JSON.stringify(ld, null, 2)}</script>`)
    .join('\n');
  html = html.replace('</head>', `${jsonLdBlock}\n</head>`);

  // Replace root div content with the crawlable noscript body
  const rootOpen = html.indexOf('<div id="root">');
  if (rootOpen !== -1) {
    const afterOpen = rootOpen + '<div id="root">'.length;
    let depth = 1;
    let i = afterOpen;
    while (i < html.length && depth > 0) {
      const nextOpen = html.indexOf('<div', i);
      const nextClose = html.indexOf('</div>', i);
      if (nextClose === -1) break;
      if (nextOpen !== -1 && nextOpen < nextClose) {
        depth++;
        i = nextOpen + 4;
      } else {
        depth--;
        if (depth === 0) {
          html = html.substring(0, afterOpen) + noscriptContent + '\n    ' + html.substring(nextClose);
          break;
        }
        i = nextClose + 6;
      }
    }
  }

  return html;
}

function buildNewsPage(): string {
  const title = 'Weekly Precious Metals Market News | MetalPrices.Online';
  const description = 'Automated weekly market analysis covering gold, silver, platinum, and palladium price movements, the US dollar, interest rates, and crude oil.';
  const canonicalPath = '/news/';

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: DOMAIN },
      { '@type': 'ListItem', position: 2, name: 'News', item: `${DOMAIN}${canonicalPath}` },
    ],
  };

  const itemListLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    itemListElement: NEWS_ARTICLES.map((a, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      url: `${DOMAIN}${newsArticlePath(a)}`,
      name: a.title,
    })),
  };

  const articleCards = NEWS_ARTICLES.map(
    (a) => `
        <article style="margin-bottom:18px;">
          <h2 style="margin:0 0 4px;"><a href="${newsArticlePath(a)}" style="color:#e2e8f0;text-decoration:none;">${escapeHtml(a.title)}</a></h2>
          <p style="margin:0;color:#64748b;font-size:13px;">${newsDisplayDate(a.date)}</p>
          <p style="margin:6px 0 0;color:#94a3b8;">${escapeHtml(a.summary)}</p>
        </article>`,
  ).join('');

  const noscriptContent = `
      <div style="font-family: Arial, sans-serif; max-width: 900px; margin: 0 auto; padding: 20px; color: #e2e8f0;">
        <h1>Weekly Precious Metals Market News</h1>
        <p style="color: #94a3b8;">Automated weekly analysis of gold, silver, platinum, and palladium price movements.</p>
        ${articleCards}
        <h2>Explore Prices</h2>
        <ul>
          <li><a href="/" style="color: #60a5fa;">Live Precious Metal Prices</a></li>
          <li><a href="/india/gold/" style="color: #60a5fa;">Gold Price in India</a></li>
          <li><a href="/united-states/gold/" style="color: #60a5fa;">Gold Price in USA</a></li>
          <li><a href="/tips/" style="color: #60a5fa;">Investment Tips &amp; Guides</a></li>
        </ul>
      </div>`;

  return renderSpaShell({ title, description, canonicalPath, jsonLd: [breadcrumbLd, itemListLd], noscriptContent });
}

function buildNewsArticlePage(a: NewsArticleData): string {
  const leadTitle = a.title.split(' — ')[0];
  const title = `${leadTitle} | MetalPrices.Online`;
  const description = a.summary;
  const canonicalPath = newsArticlePath(a);

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: DOMAIN },
      { '@type': 'ListItem', position: 2, name: 'News', item: `${DOMAIN}/news/` },
      { '@type': 'ListItem', position: 3, name: leadTitle, item: `${DOMAIN}${canonicalPath}` },
    ],
  };

  const fullBody = [a.intro, ...a.sections.flatMap((s) => s.paragraphs)].join('\n\n');

  const articleLd = {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    headline: a.title,
    datePublished: a.date,
    dateModified: a.date,
    description: a.summary,
    articleBody: fullBody,
    mainEntityOfPage: { '@type': 'WebPage', '@id': `${DOMAIN}${canonicalPath}` },
    author: { '@type': 'Organization', name: 'MetalPrices.Online', url: DOMAIN },
    publisher: {
      '@type': 'Organization',
      name: 'MetalPrices.Online',
      logo: { '@type': 'ImageObject', url: `${DOMAIN}/og-image.png` },
    },
  };

  const priceStrip = a.prices
    ? `<p style="color:#94a3b8;font-size:13px;">Gold $${fmt(a.prices.gold, 'USD')} · Silver $${fmt(a.prices.silver, 'USD')} · Platinum $${fmt(a.prices.platinum, 'USD')} · Palladium $${fmt(a.prices.palladium, 'USD')} (per troy ounce)</p>`
    : '';

  const macroStrip = a.macro
    ? `<p style="color:#64748b;font-size:13px;">Dollar Index ${a.macro.dollarIndex.toFixed(2)} · US 10Y Yield ${a.macro.us10y.toFixed(2)}% · WTI Crude $${fmt(a.macro.crude, 'USD')}</p>`
    : '';

  const introPara = `<p style="color:#cbd5e1;line-height:1.7;font-size:17px;">${escapeHtml(a.intro)}</p>`;

  const chart = a.chartSvg
    ? `<figure style="margin:20px 0;max-width:640px;">${a.chartSvg}</figure>`
    : '';

  const sectionsHtml = a.sections
    .map(
      (s) =>
        `<section>
          <h2 style="font-size:20px;margin:28px 0 10px;">${escapeHtml(s.heading)}</h2>
          ${s.paragraphs.map((p) => `<p style="color:#94a3b8;line-height:1.7;">${escapeHtml(p)}</p>`).join('\n          ')}
        </section>`,
    )
    .join('\n        ');

  const takeawaysHtml =
    a.keyTakeaways.length > 0
      ? `<section>
          <h2 style="font-size:20px;margin:28px 0 10px;">Key takeaways</h2>
          <ul style="color:#94a3b8;line-height:1.7;padding-left:20px;">
            ${a.keyTakeaways.map((t) => `<li>${escapeHtml(t)}</li>`).join('\n            ')}
          </ul>
        </section>`
      : '';

  const referencesHtml = `<section>
          <h2 style="font-size:20px;margin:28px 0 10px;">Further reading &amp; live data</h2>
          <ul style="color:#60a5fa;line-height:1.8;padding-left:20px;">
            ${NEWS_REFERENCE_LINKS.map((r) => `<li><a href="${r.href}" rel="noopener noreferrer" style="color:#60a5fa;">${escapeHtml(r.label)}</a></li>`).join('\n            ')}
          </ul>
        </section>`;

  const noscriptContent = `
      <div style="font-family: Arial, sans-serif; max-width: 760px; margin: 0 auto; padding: 20px; color: #e2e8f0;">
        <p style="margin:0 0 6px;"><a href="/news/" style="color:#60a5fa;text-decoration:none;">← All news</a></p>
        <p style="margin:0;color:#64748b;font-size:13px;">${newsDisplayDate(a.date)}</p>
        <h1 style="margin:4px 0 10px;">${escapeHtml(a.title)}</h1>
        ${introPara}
        ${priceStrip}
        ${macroStrip}
        ${chart}
        ${sectionsHtml}
        ${takeawaysHtml}
        ${referencesHtml}
      </div>`;

  return renderSpaShell({ title, description, canonicalPath, jsonLd: [breadcrumbLd, articleLd], noscriptContent });
}

// ── Tips page (SPA shell) ───────────────────────────────────────────────────

function buildTipsPage(): string {
  const title = 'Precious Metal Investment Tips & Guides | MetalPrices.Online';
  const description = 'Learn how precious metal investing works: spot vs. local price, purity and karats, bullion vs. jewellery, and dollar-cost averaging strategies for gold, silver, platinum, and palladium.';
  const canonicalPath = '/tips/';

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: DOMAIN },
      { '@type': 'ListItem', position: 2, name: 'Investment Tips', item: `${DOMAIN}${canonicalPath}` },
    ],
  };

  const noscriptContent = `
      <div style="font-family: Arial, sans-serif; max-width: 900px; margin: 0 auto; padding: 20px; color: #e2e8f0;">
        <h1>How Precious-Metal Investing Works</h1>
        <p style="color: #94a3b8;">Quick primers on pricing, purity, and strategy before you buy.</p>

        <h2>Spot price is only the starting point</h2>
        <p style="color: #94a3b8;">The quoted international spot price is the raw metal value. What you actually pay adds import duty, local VAT/GST, and a dealer or minting premium. Always compare the all-in local price, not just spot.</p>

        <h2>Purity changes value proportionally</h2>
        <p style="color: #94a3b8;">Gold is sold at different finenesses — 24K (99.9%), 22K (91.6%), 18K (75%). A 22K piece is worth roughly 91.6% of the pure-gold value of the same weight, before making charges.</p>

        <h2>Silver is volatile and industrial</h2>
        <p style="color: #94a3b8;">Silver moves more sharply than gold because half its demand is industrial (electronics, solar). It offers higher upside but larger drawdowns.</p>

        <h2>Bullion vs. jewellery for investment</h2>
        <p style="color: #94a3b8;">For pure investment exposure, bullion coins and bars minimise premium and, in some countries, qualify for VAT exemption. Jewellery carries fabrication charges you rarely recover on resale.</p>

        <h2>Cost-average, do not time the top</h2>
        <p style="color: #94a3b8;">Precious metals are a long-horizon hedge against inflation and currency risk. Buying a fixed amount at regular intervals smooths out volatility.</p>

        <h2>Explore Prices</h2>
        <ul>
          <li><a href="/" style="color: #60a5fa;">Live Precious Metal Prices</a></li>
          <li><a href="/india/gold/" style="color: #60a5fa;">Gold Price in India</a></li>
          <li><a href="/united-states/gold/" style="color: #60a5fa;">Gold Price in USA</a></li>
          <li><a href="/news/" style="color: #60a5fa;">Weekly Market News</a></li>
        </ul>
      </div>`;

  return renderSpaShell({
    title,
    description,
    canonicalPath,
    jsonLd: [breadcrumbLd],
    noscriptContent,
  });
}

// ── High-intent tool pages (SPA shells) ───────────────────────────────────────

function buildDubaiVsIndiaPage(): string {
  const india = COUNTRIES.find((c) => c.code === 'IN')!;
  const uae = COUNTRIES.find((c) => c.code === 'AE')!;
  const inGold = calcPrice(india, 'gold');
  const aeGold = calcPrice(uae, 'gold');
  const aedToInr = india.rate / uae.rate;
  const dubai24kInr = aeGold.spotPerUnit * 0.999 * aedToInr;
  const dubai22kInr = aeGold.spotPerUnit * 0.916 * aedToInr;
  const india24kInr = inGold.associationExVatPerUnit * 0.999;
  const india22kInr = inGold.associationExVatPerUnit * 0.916;
  const diff22k = india22kInr - dubai22kInr;

  const title = 'Dubai vs India Gold Price & Customs Duty Calculator | MetalPrices.Online';
  const description = `Compare live Dubai 24K (₹${fmt(dubai24kInr, 'INR')}/g) & 22K (₹${fmt(dubai22kInr, 'INR')}/g) gold prices against India (₹${fmt(india24kInr, 'INR')}/g) with UAE 5% VAT refund, making charges, and Indian customs duty.`;
  const canonicalPath = '/dubai-vs-india-gold/';

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: DOMAIN },
      { '@type': 'ListItem', position: 2, name: 'Dubai vs India Gold Calculator', item: `${DOMAIN}${canonicalPath}` },
    ],
  };

  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [
      {
        '@type': 'Question',
        name: 'Is gold cheaper in Dubai than India today?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: `Before making charges and customs duty, 22K gold in Dubai is around ₹${fmt(dubai22kInr, 'INR')}/g vs ₹${fmt(india22kInr, 'INR')}/g in India (a raw spread of ₹${fmt(diff22k, 'INR')}/g). Tourists can also reclaim ~85% of the 5% UAE VAT on jewellery at Dubai Airport.`,
        },
      },
      {
        '@type': 'Question',
        name: 'How much gold can I bring from Dubai to India duty free?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Under Indian CBIC Baggage Rules for passengers residing abroad over 1 year, male passengers may bring up to 20g (max ₹50,000) and female passengers up to 40g (max ₹1,00,000) of gold jewellery duty-free. Gold coins and bars are not eligible for duty-free allowance.',
        },
      },
    ],
  };

  const noscriptContent = `
      <div style="font-family: Arial, sans-serif; max-width: 900px; margin: 0 auto; padding: 20px; color: #e2e8f0;">
        <h1>Dubai vs India Gold Price &amp; Customs Duty Calculator</h1>
        <p style="color:#94a3b8;">Compare live DGJG Dubai gold rates (1 AED = ₹${aedToInr.toFixed(2)}) against Indian IBJA / MCX prices including tourist VAT refund, making charges, India 3% GST, and CBIC customs duty.</p>
        <ul>
          <li>🇦🇪 Dubai 24K Gold: د.إ${fmt(aeGold.spotPerUnit * 0.999, 'AED')}/g (₹${fmt(dubai24kInr, 'INR')}/g)</li>
          <li>🇦🇪 Dubai 22K Gold: د.إ${fmt(aeGold.spotPerUnit * 0.916, 'AED')}/g (₹${fmt(dubai22kInr, 'INR')}/g)</li>
          <li>🇮🇳 India 24K Gold (IBJA/MCX): ₹${fmt(india24kInr, 'INR')}/g (excl. 3% GST)</li>
          <li>🇮🇳 India 22K Gold (IBJA/MCX): ₹${fmt(india22kInr, 'INR')}/g (excl. 3% GST)</li>
        </ul>
        <p><a href="/india-gold-jewellery-calculator/">India 22K / 24K Jewellery Making Charges Calculator</a> · <a href="/india/gold/">India Gold Price</a> · <a href="/united-arab-emirates/gold/">UAE Gold Price</a></p>
      </div>`;

  return renderSpaShell({
    title,
    description,
    canonicalPath,
    jsonLd: [breadcrumbLd, faqLd],
    noscriptContent,
  });
}

function buildIndiaJewelleryPage(): string {
  const india = COUNTRIES.find((c) => c.code === 'IN')!;
  const inGold = calcPrice(india, 'gold');
  const r24 = inGold.associationExVatPerUnit * 0.999;
  const r22 = inGold.associationExVatPerUnit * 0.916;
  const r18 = inGold.associationExVatPerUnit * 0.75;

  const title = 'India Gold Jewellery Bill & Making Charges Calculator (22K / 24K + 3% GST) | MetalPrices.Online';
  const description = `Calculate exact Indian gold jewellery bills from live IBJA/MCX 24K (₹${fmt(r24, 'INR')}/g) & 22K (₹${fmt(r22, 'INR')}/g) rates with making charges (% or ₹/g), HUID hallmarking, and 3% GST.`;
  const canonicalPath = '/india-gold-jewellery-calculator/';

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: DOMAIN },
      { '@type': 'ListItem', position: 2, name: 'India Jewellery Calculator', item: `${DOMAIN}${canonicalPath}` },
    ],
  };

  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [
      {
        '@type': 'Question',
        name: 'How is a 22K gold jewellery bill calculated in India?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Indian jewellery bills follow: (Net Gold Weight × 22K Rate per gram) + Making Charges + HUID Hallmarking fee, plus 3% GST on the combined total.',
        },
      },
      {
        '@type': 'Question',
        name: 'What is the GST on gold jewellery making charges in India?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'When sold as finished jewellery by a jeweller, 3% GST applies to the entire invoice value (gold value + making charges + hallmarking).',
        },
      },
    ],
  };

  const noscriptContent = `
      <div style="font-family: Arial, sans-serif; max-width: 900px; margin: 0 auto; padding: 20px; color: #e2e8f0;">
        <h1>India Gold Jewellery Bill &amp; Making Charges Calculator</h1>
        <p style="color:#94a3b8;">Verify any Indian jeweller's counter quote against live IBJA / MCX rates per gram, pavan (8g), or tola (11.6638g) with making charges and 3% GST.</p>
        <ul>
          <li>🇮🇳 24K Gold (99.9%): ₹${fmt(r24, 'INR')}/g (₹${fmt(r24 * 10, 'INR')} / 10g)</li>
          <li>🇮🇳 22K Gold (91.6%): ₹${fmt(r22, 'INR')}/g (₹${fmt(r22 * 8, 'INR')} / 8g pavan)</li>
          <li>🇮🇳 18K Gold (75.0%): ₹${fmt(r18, 'INR')}/g</li>
        </ul>
        <p><a href="/dubai-vs-india-gold/">Dubai vs India Gold Price Calculator</a> · <a href="/india/gold/">India Gold Rates</a></p>
      </div>`;

  return renderSpaShell({
    title,
    description,
    canonicalPath,
    jsonLd: [breadcrumbLd, faqLd],
    noscriptContent,
  });
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  await loadLiveMarketRates();

  const latestNewsDate = NEWS_ARTICLES[0]?.date ?? BUILD_DATE;
  const sitemapUrls: Array<{ loc: string; lastmod?: string; priority: string; changefreq: string }> = [
    { loc: DOMAIN + '/', lastmod: BUILD_DATE, priority: '1.0', changefreq: 'always' },
    { loc: DOMAIN + '/dubai-vs-india-gold/', lastmod: BUILD_DATE, priority: '0.9', changefreq: 'daily' },
    { loc: DOMAIN + '/india-gold-jewellery-calculator/', lastmod: BUILD_DATE, priority: '0.9', changefreq: 'daily' },
    { loc: DOMAIN + '/news/', lastmod: latestNewsDate, priority: '0.7', changefreq: 'weekly' },
    { loc: DOMAIN + '/tips/', lastmod: BUILD_DATE, priority: '0.6', changefreq: 'monthly' },
  ];

  let pageCount = 0;

  // Generate high-intent tool, News, and Tips SPA shell pages
  write(path.join(DIST, 'dubai-vs-india-gold', 'index.html'), buildDubaiVsIndiaPage());
  pageCount++;
  write(path.join(DIST, 'india-gold-jewellery-calculator', 'index.html'), buildIndiaJewelleryPage());
  pageCount++;
  write(path.join(DIST, 'news', 'index.html'), buildNewsPage());
  pageCount++;
  write(path.join(DIST, 'tips', 'index.html'), buildTipsPage());
  pageCount++;

  // Per-article news detail pages
  for (const article of NEWS_ARTICLES) {
    write(path.join(DIST, 'news', article.date, article.titleSlug, 'index.html'), buildNewsArticlePage(article));
    sitemapUrls.push({ loc: `${DOMAIN}${newsArticlePath(article)}`, lastmod: article.date, priority: '0.6', changefreq: 'monthly' });
    pageCount++;
  }

  for (const country of COUNTRIES) {
    // Country overview page
    write(path.join(DIST, country.slug, 'index.html'), buildCountryPage(country));
    sitemapUrls.push({ loc: `${DOMAIN}/${country.slug}/`, lastmod: BUILD_DATE, priority: '0.9', changefreq: 'daily' });
    pageCount++;

    // Metal detail pages
    for (const metal of METALS) {
      write(path.join(DIST, country.slug, metal, 'index.html'), buildMetalPage(country, metal));
      sitemapUrls.push({ loc: `${DOMAIN}/${country.slug}/${metal}/`, lastmod: BUILD_DATE, priority: '0.8', changefreq: 'daily' });
      pageCount++;
    }
  }

  write(path.join(DIST, 'sitemap.xml'), buildSitemap(sitemapUrls));
  console.log(`✓ Generated ${pageCount} pages and sitemap.xml (${sitemapUrls.length} URLs)`);
}

main().catch((err) => {
  console.error('generate-pages failed:', err);
  process.exit(1);
});
