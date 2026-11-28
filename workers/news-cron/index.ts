interface Env {
  BACKEND_URL: string;
  NEWS_CRON_SECRET: string;
}

interface ScheduledController {
  cron: string;
  scheduledTime: number;
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

const WEEKLY_NEWS_CRON = '30 0 * * SUN';

async function callBackend(env: Env, path: string, init: RequestInit = {}): Promise<void> {
  if (!env.BACKEND_URL) {
    throw new Error('Missing BACKEND_URL environment variable');
  }
  const base = env.BACKEND_URL.replace(/\/+$/, '');
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      'User-Agent': 'metalprices-news-cron/1.0',
      ...init.headers,
    },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Backend ${path} failed (${res.status}): ${body}`);
  }
}

function runScheduledTask(controller: ScheduledController, env: Env): Promise<void> {
  if (controller.cron === WEEKLY_NEWS_CRON) {
    return callBackend(env, '/jobs/weekly-news', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.NEWS_CRON_SECRET}` },
    });
  }

  return callBackend(env, '/health');
}

export default {
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runScheduledTask(controller, env));
  },

  async fetch(): Promise<Response> {
    return new Response(JSON.stringify({ ok: true, worker: 'metalprices-news-cron' }), {
      headers: { 'Content-Type': 'application/json' },
    });
  },
};
