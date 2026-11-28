import { useEffect, useState } from 'react';
import type { CurrencyType, MetalType } from '../types/metals';
import {
  fetchHistory,
  METAL_INR_GRAM_TICKERS,
  METAL_TICKERS,
  type HistoryBar,
  type Timeframe,
} from '../services/api';

export interface HistoryPoint {
  timestamp: number; // epoch ms
  price: number; // INR per gram when currency==='INR', else USD per troy ounce
}

interface HistoryState {
  points: HistoryPoint[];
  currency: 'USD' | 'INR';
  unit: 'oz' | 'g';
  loading: boolean;
  error: string | null;
}

const cache = new Map<string, HistoryPoint[]>();

/**
 * Fetches real OHLC history for one metal, cached per metal+basis+timeframe.
 * When INR is active, fetches TradingView's native INR/gram feed (FX_IDC:*INRG)
 * so historical FX moves are baked into every bar instead of applying today's rate.
 */
export function usePriceHistory(
  metal: MetalType,
  timeframe: Timeframe,
  currency: CurrencyType = 'USD'
): HistoryState {
  const isInr = currency === 'INR';
  const seriesCurrency: 'USD' | 'INR' = isInr ? 'INR' : 'USD';
  const seriesUnit: 'oz' | 'g' = isInr ? 'g' : 'oz';
  const symbol = isInr ? METAL_INR_GRAM_TICKERS[metal] : METAL_TICKERS[metal];
  const key = `${metal}:${seriesCurrency}:${timeframe}`;

  const [state, setState] = useState<HistoryState>(() => ({
    points: cache.get(key) ?? [],
    currency: seriesCurrency,
    unit: seriesUnit,
    loading: !cache.has(key),
    error: null,
  }));

  useEffect(() => {
    const cached = cache.get(key);
    if (cached) {
      setState({
        points: cached,
        currency: seriesCurrency,
        unit: seriesUnit,
        loading: false,
        error: null,
      });
      return;
    }

    const controller = new AbortController();
    setState({
      points: [],
      currency: seriesCurrency,
      unit: seriesUnit,
      loading: true,
      error: null,
    });

    fetchHistory(metal, timeframe, controller.signal, symbol)
      .then((bars: HistoryBar[]) => {
        const points = bars.map((bar) => ({ timestamp: bar.t * 1000, price: bar.c }));
        cache.set(key, points);
        setState({
          points,
          currency: seriesCurrency,
          unit: seriesUnit,
          loading: false,
          error: null,
        });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          points: [],
          currency: seriesCurrency,
          unit: seriesUnit,
          loading: false,
          error: err instanceof Error ? err.message : 'Failed to load history',
        });
      });

    return () => controller.abort();
  }, [key, metal, timeframe, symbol, seriesCurrency, seriesUnit]);

  return state;
}
