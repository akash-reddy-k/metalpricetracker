import { TICKERS } from '../tickers.js';
import { fetchQuotesViaWebSocket } from './wsQuotes.js';

const SCANNER_URL = 'https://scanner.tradingview.com/global/scan';
const REQUEST_TIMEOUT_MS = 8000;
const MAX_TRANSIENT_ATTEMPTS = 2;
const BASE_429_COOLDOWN_MS = 5 * 60_000;
const MAX_429_COOLDOWN_MS = 15 * 60_000;

export interface Quote {
  symbol: string;
  price: number;
  change: number;
  changePercent: number;
  /** TradingView feed mode, e.g. "streaming" or "delayed_streaming_600" */
  mode: string;
  fetchedAt: number;
}

export class ScannerError extends Error {
  status?: number;
  retryAfterMs?: number;

  constructor(message: string, status?: number, retryAfterMs?: number) {
    super(message);
    this.name = 'ScannerError';
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

interface ScanItem {
  s: string;
  d: (number | string | null)[];
}

const COLUMNS = ['close', 'change', 'change_abs', 'update_mode'] as const;

let scannerCooldownUntil = 0;
let consecutiveRateLimits = 0;

function parseRetryAfterMs(header: string | null): number | undefined {
  if (!header) return undefined;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(Math.max(seconds * 1000, 60_000), 30 * 60_000);
  }
  const timestamp = Date.parse(header);
  if (Number.isFinite(timestamp)) {
    const delta = timestamp - Date.now();
    if (delta > 0) return Math.min(Math.max(delta, 60_000), 30 * 60_000);
  }
  return undefined;
}

function isTransientError(err: unknown): boolean {
  if (err instanceof ScannerError && err.status) {
    // Never rapidly retry 429; hammering extends shared-IP rate-limit windows.
    return err.status >= 500;
  }
  return true; // network/abort errors are worth one retry
}

export interface FetchQuotesOptions {
  /** Allow callers such as the news generator to fetch macro tickers outside TICKERS. */
  allowUnlisted?: boolean;
}

async function scanOnce(tickers: string[], options?: FetchQuotesOptions): Promise<Quote[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(SCANNER_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://www.tradingview.com',
        Referer: 'https://www.tradingview.com/',
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
      body: JSON.stringify({ symbols: { tickers }, columns: COLUMNS }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const retryAfterMs =
        response.status === 429 ? parseRetryAfterMs(response.headers.get('retry-after')) : undefined;
      throw new ScannerError(`scanner returned ${response.status}`, response.status, retryAfterMs);
    }

    const body = (await response.json()) as { data?: ScanItem[] };
    if (!Array.isArray(body?.data)) {
      throw new ScannerError('scanner response missing data array');
    }

    const fetchedAt = Date.now();
    const quotes: Quote[] = [];

    for (const item of body.data) {
      if (!item?.s || !Array.isArray(item.d)) continue;
      if (!options?.allowUnlisted && !TICKERS[item.s]) continue;

      const price = Number(item.d[0]);
      // A zero or non-finite close means the feed has nothing useful; skip rather
      // than publishing a price of 0 to clients.
      if (!Number.isFinite(price) || price <= 0) continue;

      quotes.push({
        symbol: item.s,
        price,
        change: Number(item.d[2]) || 0,
        changePercent: Number(item.d[1]) || 0,
        mode: typeof item.d[3] === 'string' ? item.d[3] : 'unknown',
        fetchedAt,
      });
    }

    return quotes;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFromScanner(tickers: string[], options?: FetchQuotesOptions): Promise<Quote[]> {
  let lastError: unknown;
  for (let attempt = 0; attempt < MAX_TRANSIENT_ATTEMPTS; attempt++) {
    try {
      const quotes = await scanOnce(tickers, options);
      consecutiveRateLimits = 0;
      scannerCooldownUntil = 0;
      return quotes;
    } catch (err) {
      lastError = err;
      if (!isTransientError(err) || attempt === MAX_TRANSIENT_ATTEMPTS - 1) break;
      const backoff = 300 * 2 ** attempt + Math.random() * 200;
      await new Promise((resolve) => setTimeout(resolve, backoff));
    }
  }

  throw lastError instanceof Error ? lastError : new ScannerError(String(lastError));
}

/**
 * Fetches quotes from TradingView's HTTP scanner, backing off on 429 rate limits
 * and falling back to TradingView's chart WebSocket quote session when the
 * scanner endpoint is rate-limited or unavailable.
 */
export async function fetchQuotes(
  tickers: string[],
  options?: FetchQuotesOptions
): Promise<Quote[]> {
  if (tickers.length === 0) return [];

  if (Date.now() < scannerCooldownUntil) {
    return fetchQuotesViaWebSocket(tickers, options);
  }

  try {
    return await fetchFromScanner(tickers, options);
  } catch (err) {
    if (err instanceof ScannerError && err.status === 429) {
      consecutiveRateLimits++;
      const exponent = Math.min(consecutiveRateLimits - 1, 2);
      const cooldownMs =
        err.retryAfterMs ?? Math.min(BASE_429_COOLDOWN_MS * 2 ** exponent, MAX_429_COOLDOWN_MS);
      scannerCooldownUntil = Date.now() + cooldownMs;
      console.warn(
        `[scanner] rate-limited (429); backing off HTTP scanner for ${Math.round(cooldownMs / 1000)}s and falling back to WebSocket quotes`
      );
    } else {
      console.warn(
        '[scanner] HTTP scanner failed; falling back to WebSocket quotes:',
        err instanceof Error ? err.message : String(err)
      );
    }

    try {
      return await fetchQuotesViaWebSocket(tickers, options);
    } catch (wsErr) {
      throw err instanceof Error ? err : wsErr instanceof Error ? wsErr : new ScannerError(String(wsErr));
    }
  }
}
