import { generateWeeklyArticle } from './generator.js';
import {
  fetchArticleJson,
  listNewsFiles,
  publishArticleViaPr,
  resolveGitHubToken,
  type GitHubAuthConfig,
  type PublishResult,
} from './github.js';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const CATCHUP_CHECK_MS = 6 * 60 * 60 * 1000;

export interface NewsJobStatus {
  running: boolean;
  lastRunAt: number | null;
  lastOutcome: 'idle' | 'ok' | 'skipped' | 'error';
  lastError: string | null;
  lastResult: PublishResult | null;
}

const status: NewsJobStatus = {
  running: false,
  lastRunAt: null,
  lastOutcome: 'idle',
  lastError: null,
  lastResult: null,
};

let inFlight: Promise<void> | null = null;

function readGitHubConfig(): GitHubAuthConfig {
  return {
    repository: process.env.GITHUB_REPOSITORY || 'akash-reddy-k/metalpricetracker',
    baseBranch: process.env.GITHUB_BASE_BRANCH || 'main',
    token: process.env.GITHUB_TOKEN || undefined,
    appId: process.env.NEWS_BOT_APP_ID || undefined,
    privateKey: process.env.NEWS_BOT_PRIVATE_KEY || undefined,
  };
}

function hasGitHubCredentials(cfg: GitHubAuthConfig): boolean {
  return Boolean((cfg.appId && cfg.privateKey) || cfg.token);
}

/** Parses `2026-10-25T05-03-40Z.json` into epoch ms, or null if unrecognized. */
function parseArticleFilenameMs(name: string): number | null {
  const m = name.match(/^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})Z\.json$/);
  if (!m) return null;
  const ms = Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}Z`);
  return Number.isFinite(ms) ? ms : null;
}

async function executeJob(options: { onlyIfStaleDays?: number }): Promise<void> {
  status.running = true;
  status.lastError = null;

  try {
    const cfg = readGitHubConfig();
    const ghToken = await resolveGitHubToken(cfg);
    const existingFiles = await listNewsFiles(cfg, ghToken);

    if (options.onlyIfStaleDays !== undefined && existingFiles.length > 0) {
      const latestMs = parseArticleFilenameMs(existingFiles[0].name);
      const minAgeMs = options.onlyIfStaleDays * 24 * 60 * 60 * 1000;
      if (latestMs !== null && Date.now() - latestMs < minAgeMs) {
        status.lastOutcome = 'skipped';
        status.lastRunAt = Date.now();
        return;
      }
    }

    const latestFile = existingFiles[0];
    const previousArticle = latestFile
      ? await fetchArticleJson(cfg, ghToken, latestFile.path)
      : undefined;

    const todayPrefix = new Date().toISOString().slice(0, 10);
    const sameDaySlugs = new Set<string>();
    for (const f of existingFiles) {
      if (!f.name.startsWith(todayPrefix)) break;
      const art = await fetchArticleJson(cfg, ghToken, f.path);
      if (art?.titleSlug) sameDaySlugs.add(art.titleSlug);
    }

    const article = await generateWeeklyArticle({
      previousArticle,
      sameDaySlugs,
      geminiApiKey: process.env.GEMINI_API_KEY,
      geminiModel: process.env.GEMINI_MODEL || 'gemini-3.8-flash',
    });

    const result = await publishArticleViaPr(cfg, ghToken, article, existingFiles);
    status.lastResult = result;
    status.lastOutcome = 'ok';
    status.lastRunAt = Date.now();
    console.log(
      `[news] Published ${result.articleId} via PR #${result.prNumber} (merged=${result.merged})`
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    status.lastOutcome = 'error';
    status.lastError = message;
    status.lastRunAt = Date.now();
    console.error('[news] Weekly news job failed:', err);
  } finally {
    status.running = false;
    inFlight = null;
  }
}

/** Triggers the weekly news generation job in the background if not already running. */
export function triggerWeeklyNewsJob(options: { onlyIfStaleDays?: number } = {}): {
  started: boolean;
  status: NewsJobStatus;
} {
  if (inFlight) {
    return { started: false, status: { ...status } };
  }

  inFlight = executeJob(options);
  return { started: true, status: { ...status } };
}

export function getWeeklyNewsStatus(): NewsJobStatus {
  return { ...status };
}

/**
 * Optional safety-net scheduler: when NEWS_AUTO_CATCHUP=true and GitHub
 * credentials are set, checks every 6 hours and publishes if the latest
 * article on main is at least 7 days old (e.g. if a cron ping was missed).
 */
export function startNewsCatchupLoop(): void {
  if (process.env.NEWS_AUTO_CATCHUP !== 'true') return;
  const cfg = readGitHubConfig();
  if (!hasGitHubCredentials(cfg)) {
    console.warn('[news] NEWS_AUTO_CATCHUP=true ignored — missing GitHub credentials.');
    return;
  }

  const check = () => {
    const days = SEVEN_DAYS_MS / (24 * 60 * 60 * 1000);
    triggerWeeklyNewsJob({ onlyIfStaleDays: days });
  };

  setTimeout(check, 30_000).unref?.();
  setInterval(check, CATCHUP_CHECK_MS).unref?.();
}
