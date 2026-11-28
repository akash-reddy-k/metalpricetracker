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

async function pingBackend(env: Env): Promise<void> {
  const base = env.BACKEND_URL.replace(/\/+$/, '');
  const res = await fetch(`${base}/jobs/weekly-news`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.NEWS_CRON_SECRET}`,
      'User-Agent': 'metalprices-news-cron/1.0',
    },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Backend /jobs/weekly-news failed (${res.status}): ${body}`);
  }
}

export default {
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(pingBackend(env));
  },

  async fetch(): Promise<Response> {
    return new Response(JSON.stringify({ ok: true, worker: 'metalprices-news-cron' }), {
      headers: { 'Content-Type': 'application/json' },
    });
  },
};
