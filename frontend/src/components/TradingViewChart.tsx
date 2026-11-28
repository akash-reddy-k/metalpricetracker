import React, { useEffect, useRef, useState, memo } from 'react';
import type { MetalType, CurrencyType, WeightUnit } from '../types/metals';
import { COUNTRIES, getMetalImportDuty } from '../data/countries';
import { GRAMS_PER_TROY_OZ, WEIGHT_CONVERSIONS } from '../services/priceEngine';

interface TradingViewChartProps {
  activeMetal: MetalType;
  setActiveMetal?: (metal: MetalType) => void;
  selectedCurrency: CurrencyType;
  weightUnit: WeightUnit;
}

const METAL_CODE: Record<MetalType, string> = {
  gold: 'XAU',
  silver: 'XAG',
  platinum: 'XPT',
  palladium: 'XPD',
};

const METAL_LABEL: Record<MetalType, string> = {
  gold: 'Gold',
  silver: 'Silver',
  platinum: 'Platinum',
  palladium: 'Palladium',
};

const METAL_OPTIONS: Array<{ value: MetalType; label: string; color: string }> = [
  { value: 'gold', label: 'Gold', color: '#F59E0B' },
  { value: 'silver', label: 'Silver', color: '#9CA3AF' },
  { value: 'platinum', label: 'Platinum', color: '#38BDF8' },
  { value: 'palladium', label: 'Palladium', color: '#A78BFA' },
];

/** Currencies that have native per-gram FX_IDC feeds (e.g. FX_IDC:XAUINRG). */
const NATIVE_GRAM_CURRENCIES = new Set<CurrencyType>(['USD', 'INR', 'EUR', 'IDR']);

/**
 * Forex pair multipliers to convert USD-per-gram (`FX_IDC:X*USDG`) into local currencies
 * for currencies without a native `FX_IDC:X*<CCY>G` feed.
 */
const CURRENCY_FX: Record<CurrencyType, { op: '' | '*' | '/'; pair: string }> = {
  USD: { op: '', pair: '' },
  INR: { op: '*', pair: 'FX_IDC:USDINR' },
  EUR: { op: '/', pair: 'FX:EURUSD' },
  IDR: { op: '*', pair: 'FX_IDC:USDIDR' },
  JPY: { op: '*', pair: 'FX_IDC:USDJPY' },
  AED: { op: '*', pair: 'FX_IDC:USDAED' },
  CNY: { op: '*', pair: 'FX_IDC:USDCNY' },
  RUB: { op: '*', pair: 'FX_IDC:USDRUB' },
  ZAR: { op: '*', pair: 'FX_IDC:USDZAR' },
  CAD: { op: '*', pair: 'FX_IDC:USDCAD' },
  CHF: { op: '*', pair: 'FX_IDC:USDCHF' },
  GBP: { op: '/', pair: 'FX:GBPUSD' },
  AUD: { op: '/', pair: 'FX:AUDUSD' },
};

/**
 * Build a TradingView symbol-math expression in the active currency and weight unit,
 * including the country's import duty (e.g. `FX_IDC:XAUINRG*1.15` for Gold in India per gram).
 */
function buildSymbol(
  metal: MetalType,
  currency: CurrencyType,
  weightUnit: WeightUnit
): { symbol: string; dutyPercent: number; countryFlag: string; countryName: string } {
  const code = METAL_CODE[metal];
  const country = COUNTRIES.find((c) => c.currency === currency) || COUNTRIES[0];
  const dutyPercent = getMetalImportDuty(country, metal);

  let expr: string;
  if (NATIVE_GRAM_CURRENCIES.has(currency)) {
    expr = `FX_IDC:${code}${currency}G`;
  } else {
    const fx = CURRENCY_FX[currency];
    expr = `FX_IDC:${code}USDG${fx.op}${fx.pair}`;
  }

  if (dutyPercent > 0) {
    const dutyFactor = Number((1 + dutyPercent / 100).toFixed(4));
    expr = `${expr}*${dutyFactor}`;
  }

  if (weightUnit !== 'g') {
    const gramsPerUnit = Number((WEIGHT_CONVERSIONS[weightUnit] * GRAMS_PER_TROY_OZ).toFixed(4));
    expr = `${expr}*${gramsPerUnit}`;
  }

  return {
    symbol: expr,
    dutyPercent,
    countryFlag: country.flag,
    countryName: country.name,
  };
}

type ChartInterval = 'D' | 'W' | 'M';

const INTERVAL_OPTIONS: Array<{ interval: ChartInterval; label: string }> = [
  { interval: 'D', label: 'Daily (1Y)' },
  { interval: 'W', label: 'Weekly (5Y)' },
  { interval: 'M', label: 'Monthly (All)' },
];

/**
 * Inner widget that mounts TradingView's Advanced Chart Widget.
 * The parent passes a React `key` matching `symbol + interval` so React
 * remounts a fresh, centered instance whenever symbol or timeframe changes.
 */
const TradingViewWidget: React.FC<{ symbol: string; interval: ChartInterval }> = ({
  symbol,
  interval,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const widgetDiv = document.createElement('div');
    widgetDiv.className = 'tradingview-widget-container__widget';
    widgetDiv.style.height = '100%';
    widgetDiv.style.width = '100%';
    container.appendChild(widgetDiv);

    const script = document.createElement('script');
    script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';
    script.type = 'text/javascript';
    script.async = true;
    script.innerHTML = JSON.stringify({
      autosize: true,
      symbol,
      interval,
      timezone: 'Etc/UTC',
      theme: 'dark',
      style: '1',
      locale: 'en',
      backgroundColor: 'rgba(9, 9, 15, 1)',
      gridColor: 'rgba(30, 41, 59, 0.5)',
      hide_top_toolbar: false,
      hide_legend: false,
      allow_symbol_change: false,
      save_image: false,
      calendar: false,
      hide_volume: true,
      support_host: 'https://www.tradingview.com',
      studies: ['STD;SMA'],
      // TradingView formula symbols (e.g. FX_IDC:XAUINRG*1.15) only support D/W/M bars
      // on the free embed; bottom date-range buttons trigger unsupported intraday spreads
      // and leave the chart scrolled to the left edge.
      withdateranges: false,
      disabled_features: ['header_resolutions', 'timeframes_toolbar'],
      details: false,
    });

    container.appendChild(script);

    return () => {
      if (container) container.innerHTML = '';
    };
  }, [symbol, interval]);

  return (
    <div
      ref={containerRef}
      className="tradingview-widget-container"
      style={{ height: '100%', width: '100%' }}
    />
  );
};

/**
 * Embeds TradingView's Advanced Chart Widget scaled to the user's selected
 * currency, weight unit (defaulting to per gram), and country import duty.
 */
const TradingViewChart: React.FC<TradingViewChartProps> = ({
  activeMetal,
  setActiveMetal,
  selectedCurrency,
  weightUnit,
}) => {
  const [interval, setInterval] = useState<ChartInterval>('D');
  const { symbol: tvSymbol, dutyPercent, countryFlag, countryName } = buildSymbol(
    activeMetal,
    selectedCurrency,
    weightUnit
  );

  return (
    <div className="tradingview-chart-section card-panel">
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '8px',
          marginBottom: '12px',
        }}
      >
        <div className="panel-title" style={{ marginBottom: 0 }}>
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="glow-purple-text"
          >
            <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
          </svg>
          <h2>{METAL_LABEL[activeMetal]} Price Chart — Live</h2>
        </div>
        <span
          title={`TradingView symbol: ${tvSymbol}`}
          style={{
            fontSize: '12px',
            fontWeight: 600,
            color: 'var(--text-muted)',
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid var(--border-color)',
            padding: '4px 10px',
            borderRadius: '6px',
          }}
        >
          {countryFlag} {selectedCurrency} / {weightUnit}
          {dutyPercent > 0 ? ` • +${dutyPercent}% ${countryName} Duty` : ''}
        </span>
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px',
          marginBottom: '12px',
        }}
      >
        {setActiveMetal ? (
          <div className="metal-toggles" style={{ marginBottom: 0 }}>
            {METAL_OPTIONS.map((m) => (
              <button
                key={m.value}
                className={`tf-btn ${activeMetal === m.value ? 'active' : ''}`}
                onClick={() => setActiveMetal(m.value)}
                style={
                  activeMetal === m.value
                    ? { borderColor: m.color, color: m.color }
                    : undefined
                }
              >
                {m.label}
              </button>
            ))}
          </div>
        ) : (
          <div />
        )}

        <div className="timeframe-toggles">
          {INTERVAL_OPTIONS.map((opt) => (
            <button
              key={opt.interval}
              className={`tf-btn ${interval === opt.interval ? 'active' : ''}`}
              onClick={() => setInterval(opt.interval)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="tv-chart-wrapper">
        <TradingViewWidget key={`${tvSymbol}-${interval}`} symbol={tvSymbol} interval={interval} />
      </div>
    </div>
  );
};

export default memo(TradingViewChart);
