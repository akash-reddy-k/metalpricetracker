import { TICKERS } from '../tickers.js';
import type { Quote } from './scanner.js';
import { call, connectTradingViewSocket, decodeFrames, frame, randomId } from './ws.js';

const WS_QUOTE_TIMEOUT_MS = 10_000;

interface QuoteAccumulator {
  lp?: number;
  ch?: number;
  chp?: number;
  update_mode?: string;
}

interface QuoteDataMessage {
  n?: string;
  s?: string;
  v?: Partial<QuoteAccumulator>;
}

function collectValidQuotes(
  accumulated: Map<string, QuoteAccumulator>,
  fetchedAt: number,
  allowUnlisted: boolean
): Quote[] {
  const quotes: Quote[] = [];

  for (const [symbol, data] of accumulated) {
    if (!allowUnlisted && !TICKERS[symbol]) continue;
    const price = Number(data.lp);
    if (!Number.isFinite(price) || price <= 0) continue;

    quotes.push({
      symbol,
      price,
      change: Number(data.ch) || 0,
      changePercent: Number(data.chp) || 0,
      mode: typeof data.update_mode === 'string' ? data.update_mode : 'unknown',
      fetchedAt,
    });
  }

  return quotes;
}

/**
 * Fallback quote fetcher using TradingView's chart WebSocket quote session.
 * Works when the HTTP scanner endpoint is rate-limited (429) on shared cloud IPs,
 * covering spot metals, FX pairs, COMEX, NYMEX, and TOCOM (exchange-restricted
 * MCX/SHFE contracts require the HTTP scanner or derived-spot fallback).
 */
export async function fetchQuotesViaWebSocket(
  tickers: string[],
  options?: { allowUnlisted?: boolean }
): Promise<Quote[]> {
  if (tickers.length === 0) return [];
  const allowUnlisted = Boolean(options?.allowUnlisted);

  const socket = await connectTradingViewSocket((message) => new Error(message));
  const quoteSession = randomId('qs_');
  const accumulated = new Map<string, QuoteAccumulator>();
  const completed = new Set<string>();

  try {
    return await new Promise<Quote[]>((resolve, reject) => {
      let settled = false;
      let handshakeDone = false;

      const finishWithResult = (fallbackReason: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        socket.close();
        const quotes = collectValidQuotes(accumulated, Date.now(), allowUnlisted);
        if (quotes.length > 0) {
          resolve(quotes);
        } else {
          reject(new Error(fallbackReason));
        }
      };

      const timer = setTimeout(() => {
        finishWithResult('websocket quote request timed out with no usable quotes');
      }, WS_QUOTE_TIMEOUT_MS);

      socket.onError((err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        socket.close();
        const quotes = collectValidQuotes(accumulated, Date.now(), allowUnlisted);
        if (quotes.length > 0) resolve(quotes);
        else reject(err);
      });

      socket.onClose(() => {
        finishWithResult('websocket quote connection closed before receiving quotes');
      });

      socket.onMessage((raw) => {
        for (const part of decodeFrames(raw)) {
          if (part.startsWith('~h~')) {
            socket.send(frame(part));
            continue;
          }

          if (!handshakeDone) {
            handshakeDone = true;
            socket.send(call('set_auth_token', ['unauthorized_user_token']));
            socket.send(call('quote_create_session', [quoteSession]));
            socket.send(call('quote_set_fields', [quoteSession, 'lp', 'ch', 'chp', 'update_mode']));
            socket.send(call('quote_add_symbols', [quoteSession, ...tickers]));
            continue;
          }

          let message: { m?: string; p?: unknown[] };
          try {
            message = JSON.parse(part) as { m?: string; p?: unknown[] };
          } catch {
            continue;
          }

          if (message.m === 'critical_error') {
            finishWithResult('TradingView WebSocket quote session reported critical_error');
            return;
          }

          if (message.m === 'qsd') {
            const payload = message.p?.[1] as QuoteDataMessage | undefined;
            if (!payload?.n || payload.s !== 'ok' || !payload.v) continue;

            const prev = accumulated.get(payload.n) ?? {};
            accumulated.set(payload.n, {
              lp: payload.v.lp ?? prev.lp,
              ch: payload.v.ch ?? prev.ch,
              chp: payload.v.chp ?? prev.chp,
              update_mode: payload.v.update_mode ?? prev.update_mode,
            });
          }

          if (message.m === 'quote_completed') {
            const symbol = message.p?.[1];
            if (typeof symbol === 'string') completed.add(symbol);
            if (completed.size >= tickers.length) {
              finishWithResult('websocket quote session returned no usable quotes');
              return;
            }
          }
        }
      });
    });
  } finally {
    socket.close();
  }
}
