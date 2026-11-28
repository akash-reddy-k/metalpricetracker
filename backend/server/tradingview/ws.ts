const WS_URL = 'wss://data.tradingview.com/socket.io/websocket?from=chart%2F';
const ORIGIN = 'https://www.tradingview.com';

export interface TradingViewSocket {
  send(data: string): void;
  close(): void;
  onMessage(handler: (data: string) => void): void;
  onClose(handler: () => void): void;
  onError(handler: (err: Error) => void): void;
}

/** TradingView frames every message as `~m~<length>~m~<payload>`. */
export function frame(payload: string): string {
  return `~m~${payload.length}~m~${payload}`;
}

export function call(method: string, params: unknown[]): string {
  return frame(JSON.stringify({ m: method, p: params }));
}

export function randomId(prefix: string): string {
  return prefix + Math.random().toString(36).slice(2, 14);
}

/** Splits a raw TradingView WebSocket packet into individual framed payloads. */
export function decodeFrames(raw: string): string[] {
  const frames: string[] = [];
  let cursor = 0;

  while (cursor < raw.length) {
    if (!raw.startsWith('~m~', cursor)) {
      return raw.split(/~m~\d+~m~/).filter(Boolean);
    }
    const lenStart = cursor + 3;
    const lenEnd = raw.indexOf('~m~', lenStart);
    if (lenEnd === -1) break;

    const length = Number(raw.slice(lenStart, lenEnd));
    if (!Number.isInteger(length) || length < 0) {
      return raw.split(/~m~\d+~m~/).filter(Boolean);
    }

    const payloadStart = lenEnd + 3;
    const payloadEnd = payloadStart + length;
    frames.push(raw.slice(payloadStart, payloadEnd));
    cursor = payloadEnd;
  }

  return frames;
}

function wrap(ws: WebSocket, createError: (message: string) => Error): TradingViewSocket {
  return {
    send: (data) => ws.send(data),
    close: () => {
      try {
        ws.close();
      } catch {
        /* already closed */
      }
    },
    onMessage: (handler) =>
      ws.addEventListener('message', (event: MessageEvent) => {
        handler(typeof event.data === 'string' ? event.data : String(event.data));
      }),
    onClose: (handler) => ws.addEventListener('close', () => handler()),
    onError: (handler) =>
      ws.addEventListener('error', () => handler(createError('websocket error'))),
  };
}

/** Opens a TradingView chart WebSocket connection with the expected Origin header. */
export async function connectTradingViewSocket(
  createError: (message: string) => Error
): Promise<TradingViewSocket> {
  const ws = new WebSocket(WS_URL, { headers: { Origin: ORIGIN } } as unknown as string[]);
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener('open', () => resolve(), { once: true });
    ws.addEventListener('error', () => reject(createError('websocket connect failed')), {
      once: true,
    });
  });
  return wrap(ws, createError);
}
