import { TICKERS } from '../tickers.js';
import { call, connectTradingViewSocket, decodeFrames, frame, randomId } from './ws.js';

const HISTORY_TIMEOUT_MS = 15000;

export type Range = '24h' | '7d' | '30d' | '1y' | '5y';

interface RangeSpec {
  resolution: string;
  bars: number;
  /** Suggested edge cache lifetime; intraday data goes stale faster than monthly. */
  cacheSeconds: number;
}

export const RANGES: Record<Range, RangeSpec> = {
  '24h': { resolution: '60', bars: 24, cacheSeconds: 300 },
  '7d': { resolution: '240', bars: 42, cacheSeconds: 900 },
  '30d': { resolution: '1D', bars: 30, cacheSeconds: 3600 },
  '1y': { resolution: '1W', bars: 52, cacheSeconds: 21600 },
  '5y': { resolution: '1M', bars: 60, cacheSeconds: 86400 },
};

export function isRange(value: string): value is Range {
  return value in RANGES;
}

export interface Bar {
  /** Bar open time, UNIX seconds (as TradingView reports it). */
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
}

export class HistoryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HistoryError';
  }
}

/** Fetches OHLC bars for an allowlisted ticker over the given range. */
export async function fetchHistory(ticker: string, range: Range): Promise<Bar[]> {
  const spec = TICKERS[ticker];
  if (!spec) throw new HistoryError(`ticker not allowed: ${ticker}`);

  const { resolution, bars: barCount } = RANGES[range];
  const socket = await connectTradingViewSocket((message) => new HistoryError(message));
  const chartSession = randomId('cs_');
  const seriesId = 'sds_1';
  const bars: Bar[] = [];

  try {
    return await new Promise<Bar[]>((resolve, reject) => {
      let handshakeDone = false;
      const timer = setTimeout(() => {
        reject(new HistoryError(`history request timed out for ${ticker} ${range}`));
      }, HISTORY_TIMEOUT_MS);

      const finish = (fn: () => void) => {
        clearTimeout(timer);
        socket.close();
        fn();
      };

      socket.onError((err) => finish(() => reject(err)));
      socket.onClose(() =>
        finish(() =>
          bars.length > 0
            ? resolve(bars)
            : reject(new HistoryError(`connection closed before data for ${ticker}`))
        )
      );

      socket.onMessage((raw) => {
        const frames = decodeFrames(raw);
        for (const part of frames) {
          if (part.startsWith('~h~')) {
            socket.send(frame(part));
            continue;
          }

          // The first server message carries the session; that is our cue to set up.
          if (!handshakeDone) {
            handshakeDone = true;
            socket.send(call('set_auth_token', ['unauthorized_user_token']));
            socket.send(call('chart_create_session', [chartSession, '']));
            socket.send(
              call('resolve_symbol', [
                chartSession,
                'sym_1',
                `={"symbol":"${ticker}","adjustment":"splits"}`,
              ])
            );
            socket.send(
              call('create_series', [chartSession, seriesId, 's1', 'sym_1', resolution, barCount, ''])
            );
            continue;
          }

          let message: { m?: string; p?: unknown[] };
          try {
            message = JSON.parse(part);
          } catch {
            continue;
          }

          if (
            message.m === 'symbol_error' ||
            message.m === 'series_error' ||
            message.m === 'critical_error'
          ) {
            finish(() => reject(new HistoryError(`TradingView rejected ${ticker}: ${message.m}`)));
            return;
          }

          if (message.m === 'timescale_update') {
            const payload = message.p?.[1] as Record<string, { s?: { v: number[] }[] }> | undefined;
            for (const point of payload?.[seriesId]?.s ?? []) {
              const [t, o, h, l, c] = point.v;
              if (Number.isFinite(t) && Number.isFinite(c)) {
                bars.push({ t, o, h, l, c });
              }
            }
          }

          if (message.m === 'series_completed') {
            finish(() =>
              bars.length > 0
                ? resolve(bars.sort((a, b) => a.t - b.t))
                : reject(new HistoryError(`no bars returned for ${ticker} ${range}`))
            );
            return;
          }
        }
      });
    });
  } finally {
    socket.close();
  }
}
