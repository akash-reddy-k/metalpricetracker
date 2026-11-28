import type { Quote } from './tradingview/scanner.js';

const GRAMS_PER_TROY_OZ = 31.1034768;

export type MetalType = 'gold' | 'silver' | 'platinum' | 'palladium';
export type AssociationBasis = 'exchange' | 'derived-spot';
type ContractUnit = 'g' | '10g' | 'kg' | 'oz';

export interface AssociationMetalRate {
  metal: MetalType;
  basis: AssociationBasis;
  /** Reference price per gram in the country's local currency at full purity (24K / 999 fine). */
  perGramPure: number;
  /** True when the upstream local exchange contract itself embeds VAT (e.g. SHFE Silver includes 13% VAT). */
  includesVat?: boolean;
  sources: string[];
  basisLabel: string;
  note: string;
}

export interface CountryAssociationRates {
  countryCode: string;
  countryName: string;
  currency: string;
  associationName: string;
  associationShort: string;
  metals: Record<MetalType, AssociationMetalRate | null>;
}

interface ExchangeAnchor {
  ticker: string;
  unit: ContractUnit;
  premiumMultiplier?: number;
  includesVat?: boolean;
  basisLabel: string;
  note: string;
}

interface SpotFallback {
  dutyPercent: number;
  vatMultiplier?: number;
  includesVat?: boolean;
  basisLabel: string;
  note: string;
}

interface MetalRule {
  exchange?: ExchangeAnchor;
  fallback: SpotFallback;
}

interface CountryAssociationSpec {
  countryCode: string;
  countryName: string;
  currency: string;
  associationName: string;
  associationShort: string;
  fxTicker: string | null;
  metals: Record<MetalType, MetalRule>;
}

const SPOT_TICKER: Record<MetalType, string> = {
  gold: 'TVC:GOLD',
  silver: 'TVC:SILVER',
  platinum: 'TVC:PLATINUM',
  palladium: 'TVC:PALLADIUM',
};

const UNIT_TO_GRAMS: Record<ContractUnit, number> = {
  g: 1,
  '10g': 10,
  kg: 1000,
  oz: GRAMS_PER_TROY_OZ,
};

function spotAssociationSpec(
  countryCode: string,
  countryName: string,
  currency: string,
  associationName: string,
  associationShort: string,
  fxTicker: string | null,
  basisLabel: string,
  noteForMetal: (metal: MetalType) => string,
  dutyByMetal: Partial<Record<MetalType, number>> = {}
): CountryAssociationSpec {
  const buildRule = (metal: MetalType): MetalRule => ({
    fallback: {
      dutyPercent: dutyByMetal[metal] ?? 0,
      basisLabel,
      note: noteForMetal(metal),
    },
  });

  return {
    countryCode,
    countryName,
    currency,
    associationName,
    associationShort,
    fxTicker,
    metals: {
      gold: buildRule('gold'),
      silver: buildRule('silver'),
      platinum: buildRule('platinum'),
      palladium: buildRule('palladium'),
    },
  };
}

const COUNTRY_SPECS: CountryAssociationSpec[] = [
  {
    countryCode: 'IN',
    countryName: 'India',
    currency: 'INR',
    associationName: 'India Bullion & Jewellers Association (IBJA / MCX)',
    associationShort: 'IBJA / MCX',
    fxTicker: 'FX_IDC:USDINR',
    metals: {
      gold: {
        exchange: {
          ticker: 'MCX:GOLD1!',
          unit: '10g',
          premiumMultiplier: 1.0022,
          basisLabel: 'MCX + IBJA premium',
          note: '24K reference rate derived from MCX gold futures plus the typical IBJA bullion association premium (0.22%). Indicative, before 3% GST and making charges.',
        },
        fallback: {
          dutyPercent: 6,
          vatMultiplier: 1.03,
          includesVat: true,
          basisLabel: 'Spot + 6% duty + 3% GST',
          note: 'Derived from international spot with 6% import duty and 3% GST because MCX gold futures are currently unavailable.',
        },
      },
      silver: {
        exchange: {
          ticker: 'MCX:SILVER1!',
          unit: 'kg',
          premiumMultiplier: 1.0037,
          basisLabel: 'MCX + IBJA premium',
          note: '999-fine reference rate derived from MCX silver futures plus the typical IBJA bullion association premium (0.37%). Indicative, before 3% GST and dealer markup.',
        },
        fallback: {
          dutyPercent: 6,
          vatMultiplier: 1.03,
          includesVat: true,
          basisLabel: 'Spot + 6% duty + 3% GST',
          note: 'Derived from international spot with 6% import duty and 3% GST because MCX silver futures are currently unavailable.',
        },
      },
      platinum: {
        fallback: {
          dutyPercent: 15.4,
          basisLabel: 'Spot + 15.4% import duty',
          note: 'Platinum has no active domestic MCX contract; derived from international spot converted to INR plus India 15.4% import duty (before 18% GST).',
        },
      },
      palladium: {
        fallback: {
          dutyPercent: 15.0,
          basisLabel: 'Spot + 15% import duty',
          note: 'Palladium has no active domestic MCX contract; derived from international spot converted to INR plus India 15% import duty (before 18% GST).',
        },
      },
    },
  },
  {
    countryCode: 'US',
    countryName: 'United States',
    currency: 'USD',
    associationName: 'COMEX / NYMEX (CME Group)',
    associationShort: 'COMEX / NYMEX',
    fxTicker: null,
    metals: {
      gold: {
        exchange: {
          ticker: 'COMEX:GC1!',
          unit: 'oz',
          basisLabel: 'COMEX GC1! futures',
          note: 'US benchmark anchored to COMEX front-month gold futures settlement in USD (before state sales tax and dealer premiums).',
        },
        fallback: {
          dutyPercent: 0,
          basisLabel: 'LBMA / US Spot USD',
          note: 'Derived from live USD international spot while COMEX gold futures are unavailable.',
        },
      },
      silver: {
        exchange: {
          ticker: 'COMEX:SI1!',
          unit: 'oz',
          basisLabel: 'COMEX SI1! futures',
          note: 'US benchmark anchored to COMEX front-month silver futures settlement in USD (before state sales tax and dealer premiums).',
        },
        fallback: {
          dutyPercent: 0,
          basisLabel: 'LBMA / US Spot USD',
          note: 'Derived from live USD international spot while COMEX silver futures are unavailable.',
        },
      },
      platinum: {
        exchange: {
          ticker: 'NYMEX:PL1!',
          unit: 'oz',
          basisLabel: 'NYMEX PL1! futures',
          note: 'US benchmark anchored to NYMEX front-month platinum futures settlement in USD (before state sales tax and dealer premiums).',
        },
        fallback: {
          dutyPercent: 0,
          basisLabel: 'LBMA / US Spot USD',
          note: 'Derived from live USD international spot while NYMEX platinum futures are unavailable.',
        },
      },
      palladium: {
        exchange: {
          ticker: 'NYMEX:PA1!',
          unit: 'oz',
          basisLabel: 'NYMEX PA1! futures',
          note: 'US benchmark anchored to NYMEX front-month palladium futures settlement in USD (before state sales tax and dealer premiums).',
        },
        fallback: {
          dutyPercent: 0,
          basisLabel: 'LBMA / US Spot USD',
          note: 'Derived from live USD international spot while NYMEX palladium futures are unavailable.',
        },
      },
    },
  },
  {
    countryCode: 'CN',
    countryName: 'China',
    currency: 'CNY',
    associationName: 'Shanghai Gold & Futures Exchange (SGE / SHFE)',
    associationShort: 'SGE / SHFE',
    fxTicker: 'FX_IDC:USDCNY',
    metals: {
      gold: {
        exchange: {
          ticker: 'SHFE:AU1!',
          unit: 'g',
          basisLabel: 'SHFE AU1! (SGE parity, 0% VAT)',
          note: 'Chinese domestic gold benchmark anchored to SHFE front-month gold futures in CNY/g (investment bullion on SGE/SHFE is VAT-exempt).',
        },
        fallback: {
          dutyPercent: 0,
          basisLabel: 'Spot CNY (0% duty)',
          note: 'Derived from international spot converted to CNY while SHFE gold futures are unavailable.',
        },
      },
      silver: {
        exchange: {
          ticker: 'SHFE:AG1!',
          unit: 'kg',
          includesVat: true,
          basisLabel: 'SHFE AG1! (incl. 13% VAT)',
          note: 'Chinese domestic silver benchmark anchored to SHFE front-month silver futures in CNY/kg (SHFE silver quotes include China 13% VAT).',
        },
        fallback: {
          dutyPercent: 0,
          vatMultiplier: 1.13,
          includesVat: true,
          basisLabel: 'Spot CNY + 13% VAT',
          note: 'Derived from international spot converted to CNY with 13% VAT while SHFE silver futures are unavailable.',
        },
      },
      platinum: {
        fallback: {
          dutyPercent: 0,
          basisLabel: 'SGE Spot CNY (excl. 13% VAT)',
          note: 'Derived from international spot converted to CNY (0% import duty; before 13% domestic VAT).',
        },
      },
      palladium: {
        fallback: {
          dutyPercent: 0,
          basisLabel: 'Spot CNY (excl. 13% VAT)',
          note: 'Derived from international spot converted to CNY (0% import duty; before 13% domestic VAT).',
        },
      },
    },
  },
  {
    countryCode: 'JP',
    countryName: 'Japan',
    currency: 'JPY',
    associationName: 'Osaka Exchange / TOCOM (JPX)',
    associationShort: 'OSE / TOCOM',
    fxTicker: 'FX_IDC:USDJPY',
    metals: {
      gold: {
        exchange: {
          ticker: 'TOCOM:TGD1!',
          unit: 'g',
          basisLabel: 'OSE / TOCOM TGD1!',
          note: 'Japanese gold benchmark anchored to Osaka Exchange (TOCOM) gold futures in JPY/g (before 10% consumption tax).',
        },
        fallback: {
          dutyPercent: 0,
          basisLabel: 'JPX Spot JPY (excl. 10% tax)',
          note: 'Derived from international spot converted to JPY (0% import duty; before 10% consumption tax).',
        },
      },
      silver: {
        fallback: {
          dutyPercent: 0,
          basisLabel: 'JPX Spot JPY (excl. 10% tax)',
          note: 'Derived from international spot converted to JPY (0% import duty; before 10% consumption tax).',
        },
      },
      platinum: {
        exchange: {
          ticker: 'TOCOM:TPL1!',
          unit: 'g',
          basisLabel: 'OSE / TOCOM TPL1!',
          note: 'Japanese platinum benchmark anchored to Osaka Exchange (TOCOM) platinum futures in JPY/g (before 10% consumption tax).',
        },
        fallback: {
          dutyPercent: 0,
          basisLabel: 'JPX Spot JPY (excl. 10% tax)',
          note: 'Derived from international spot converted to JPY (0% import duty; before 10% consumption tax).',
        },
      },
      palladium: {
        fallback: {
          dutyPercent: 0,
          basisLabel: 'JPX Spot JPY (excl. 10% tax)',
          note: 'Derived from international spot converted to JPY (0% import duty; before 10% consumption tax).',
        },
      },
    },
  },
  spotAssociationSpec(
    'GB',
    'United Kingdom',
    'GBP',
    'London Bullion Market Association (LBMA)',
    'LBMA',
    'FX_IDC:USDGBP',
    'LBMA GBP reference',
    (metal) =>
      metal === 'gold'
        ? 'UK reference rate aligned to LBMA London wholesale spot in GBP (0% import duty; investment gold is VAT-exempt at 0%).'
        : 'UK reference rate aligned to LBMA London wholesale spot in GBP (0% import duty; retail bullion carries 20% UK VAT).'
  ),
  spotAssociationSpec(
    'DE',
    'Germany',
    'EUR',
    'LBMA Euro / Frankfurt Bullion Market',
    'LBMA EUR',
    'FX_IDC:USDEUR',
    'LBMA EUR reference',
    (metal) =>
      metal === 'gold'
        ? 'German reference rate aligned to LBMA Euro wholesale spot (0% import duty; investment gold is VAT-exempt at 0% in the EU).'
        : 'German reference rate aligned to LBMA Euro wholesale spot (0% import duty; silver, platinum, and palladium carry 19% VAT).'
  ),
  spotAssociationSpec(
    'CH',
    'Switzerland',
    'CHF',
    'Zurich Bullion Market / LBMA CHF',
    'Zurich / LBMA',
    'FX_IDC:USDCHF',
    'Zurich / LBMA CHF',
    (metal) =>
      metal === 'gold'
        ? 'Swiss reference rate aligned to Zurich / LBMA wholesale spot in CHF (0% import duty; investment gold is VAT-exempt at 0%).'
        : 'Swiss reference rate aligned to Zurich / LBMA wholesale spot in CHF (0% import duty; retail bullion carries 8.1% Swiss VAT).'
  ),
  spotAssociationSpec(
    'AE',
    'United Arab Emirates',
    'AED',
    'Dubai Gold & Jewellery Group (DGJG / DMCC)',
    'DGJG / DMCC',
    'FX_IDC:USDAED',
    'DGJG Bullion (0% duty)',
    (metal) =>
      metal === 'gold' || metal === 'silver' || metal === 'platinum'
        ? 'Dubai Gold & Jewellery Group (DGJG) 24K/999 bullion reference rate in AED (0% import duty and 0% VAT on investment-grade ≥99% bullion; 5% VAT applies to jewellery).'
        : 'Dubai bullion reference rate in AED converted from international spot (before retail making charges and 5% VAT where applicable).'
  ),
  spotAssociationSpec(
    'CA',
    'Canada',
    'CAD',
    'Royal Canadian Mint / Canadian Bullion',
    'RCM / Spot',
    'FX_IDC:USDCAD',
    'RCM / Spot CAD',
    () =>
      'Canadian reference rate aligned to LBMA/COMEX spot in CAD (0% import duty; ≥99.5% investment gold, silver, and platinum are GST/HST-exempt).'
  ),
  spotAssociationSpec(
    'AU',
    'Australia',
    'AUD',
    'Perth Mint / ABC Bullion Reference',
    'Perth Mint',
    'FX_IDC:USDAUD',
    'Perth Mint / Spot AUD',
    () =>
      'Australian reference rate aligned to Perth Mint / international spot in AUD (0% import duty; investment-grade precious metals are GST-exempt at 0%).'
  ),
  spotAssociationSpec(
    'RU',
    'Russia',
    'RUB',
    'Moscow Exchange (MOEX) / CBR Reference',
    'MOEX / CBR',
    'FX_IDC:USDRUB',
    'MOEX / CBR RUB parity',
    (metal) =>
      metal === 'gold'
        ? 'Russian domestic reference aligned to MOEX / CBR RUB parity (0% import duty; investment gold bars for individuals are 0% VAT).'
        : 'Russian domestic reference aligned to MOEX / CBR RUB parity (0% import duty; before 20% VAT where applicable).'
  ),
  spotAssociationSpec(
    'ID',
    'Indonesia',
    'IDR',
    'Antam (Logam Mulia) / ICDX',
    'Antam / ICDX',
    'FX_IDC:USDIDR',
    'Antam / ICDX (+7.5% basis)',
    () =>
      'Indonesian domestic bullion reference derived from USD/IDR spot plus 7.5% local import and refining basis (before 11% VAT / PPh 22).',
    { gold: 7.5, silver: 7.5, platinum: 7.5, palladium: 7.5 }
  ),
  spotAssociationSpec(
    'ZA',
    'South Africa',
    'ZAR',
    'Rand Refinery / JSE Bullion',
    'Rand Refinery',
    'FX_IDC:USDZAR',
    'Rand Refinery ZAR',
    (metal) =>
      metal === 'gold'
        ? 'South African reference rate aligned to Rand Refinery USD/ZAR spot (0% import duty; Krugerrands are 0% VAT, bars carry 15% VAT).'
        : 'South African reference rate aligned to Rand Refinery USD/ZAR spot (0% import duty; before 15% VAT).'
  ),
];

function resolveMetalRate(
  metal: MetalType,
  spec: CountryAssociationSpec,
  quotes: Map<string, Quote>
): AssociationMetalRate | null {
  const rule = spec.metals[metal];

  if (rule.exchange) {
    const quote = quotes.get(rule.exchange.ticker);
    if (quote && quote.price > 0) {
      const perGramPure =
        (quote.price / UNIT_TO_GRAMS[rule.exchange.unit]) * (rule.exchange.premiumMultiplier ?? 1);
      return {
        metal,
        basis: 'exchange',
        perGramPure,
        includesVat: rule.exchange.includesVat,
        sources: [rule.exchange.ticker],
        basisLabel: rule.exchange.basisLabel,
        note: rule.exchange.note,
      };
    }
  }

  const spotTicker = SPOT_TICKER[metal];
  const spotQuote = quotes.get(spotTicker);
  if (!spotQuote || spotQuote.price <= 0) return null;

  const fxRate = spec.fxTicker ? quotes.get(spec.fxTicker)?.price : 1;
  if (!fxRate || fxRate <= 0) return null;

  const perGramPure =
    ((spotQuote.price * fxRate) / GRAMS_PER_TROY_OZ) *
    (1 + rule.fallback.dutyPercent / 100) *
    (rule.fallback.vatMultiplier ?? 1);

  return {
    metal,
    basis: 'derived-spot',
    perGramPure,
    includesVat: rule.fallback.includesVat,
    sources: spec.fxTicker ? [spotTicker, spec.fxTicker] : [spotTicker],
    basisLabel: rule.fallback.basisLabel,
    note: rule.fallback.note,
  };
}

/**
 * Builds local market association reference rates across all 13 supported countries.
 * Prefers active domestic futures/exchange settlements (India MCX, US COMEX/NYMEX,
 * China SHFE, Japan OSE/TOCOM) where TradingView carries them and falls back to
 * each country's local bullion association convention off international spot.
 */
export function buildAssociationRates(
  quotes: Map<string, Quote>
): Record<string, CountryAssociationRates> {
  const result: Record<string, CountryAssociationRates> = {};

  for (const spec of COUNTRY_SPECS) {
    result[spec.countryCode] = {
      countryCode: spec.countryCode,
      countryName: spec.countryName,
      currency: spec.currency,
      associationName: spec.associationName,
      associationShort: spec.associationShort,
      metals: {
        gold: resolveMetalRate('gold', spec, quotes),
        silver: resolveMetalRate('silver', spec, quotes),
        platinum: resolveMetalRate('platinum', spec, quotes),
        palladium: resolveMetalRate('palladium', spec, quotes),
      },
    };
  }

  return result;
}
