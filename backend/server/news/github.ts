import { createSign } from 'node:crypto';
import type { NewsArticle } from './generator.js';

const GITHUB_API = 'https://api.github.com';
const NEWS_DIR_PATH = 'frontend/src/data/news';
const MAX_ARTICLES = 52;

export interface GitHubAuthConfig {
  repository: string;
  baseBranch: string;
  /** Fine-grained PAT (Contents: Write, Pull requests: Write), optional if App credentials are set. */
  token?: string;
  appId?: string;
  privateKey?: string;
}

interface ContentEntry {
  name: string;
  path: string;
  sha: string;
  type: 'file' | 'dir';
}

function base64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function createAppJwt(appId: string, privateKeyPem: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64Url(JSON.stringify({ iat: now - 60, exp: now + 540, iss: appId }));
  const signingInput = `${header}.${payload}`;
  const normalizedKey = privateKeyPem.replace(/\\n/g, '\n');
  const signature = createSign('RSA-SHA256').update(signingInput).sign(normalizedKey);
  return `${signingInput}.${base64Url(signature)}`;
}

async function ghFetch<T>(
  path: string,
  token: string,
  init: RequestInit = {}
): Promise<T> {
  const res = await fetch(`${GITHUB_API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'metalpricetracker-backend',
      ...init.headers,
    },
    signal: init.signal ?? AbortSignal.timeout(20_000),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`GitHub ${init.method ?? 'GET'} ${path} failed (${res.status}): ${body}`);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Resolves either a GitHub App installation token (for ruleset bypass) or a PAT. */
export async function resolveGitHubToken(cfg: GitHubAuthConfig): Promise<string> {
  if (cfg.appId && cfg.privateKey) {
    const jwt = createAppJwt(cfg.appId, cfg.privateKey);
    const installation = await ghFetch<{ id: number }>(
      `/repos/${cfg.repository}/installation`,
      jwt
    );
    const instToken = await ghFetch<{ token: string }>(
      `/app/installations/${installation.id}/access_tokens`,
      jwt,
      { method: 'POST' }
    );
    return instToken.token;
  }

  if (cfg.token) return cfg.token;
  throw new Error('Missing GitHub credentials (set NEWS_BOT_APP_ID + NEWS_BOT_PRIVATE_KEY, or GITHUB_TOKEN)');
}

/** Lists existing article JSON files on the base branch, sorted newest-first by filename. */
export async function listNewsFiles(
  cfg: GitHubAuthConfig,
  token: string
): Promise<ContentEntry[]> {
  try {
    const entries = await ghFetch<ContentEntry[]>(
      `/repos/${cfg.repository}/contents/${NEWS_DIR_PATH}?ref=${encodeURIComponent(cfg.baseBranch)}`,
      token
    );
    return entries
      .filter((e) => e.type === 'file' && e.name.endsWith('.json'))
      .sort((a, b) => b.name.localeCompare(a.name));
  } catch (err) {
    if (err instanceof Error && err.message.includes('(404)')) return [];
    throw err;
  }
}

export async function fetchArticleJson(
  cfg: GitHubAuthConfig,
  token: string,
  filePath: string
): Promise<NewsArticle | undefined> {
  try {
    const file = await ghFetch<{ content?: string; encoding?: string }>(
      `/repos/${cfg.repository}/contents/${filePath}?ref=${encodeURIComponent(cfg.baseBranch)}`,
      token
    );
    if (!file.content) return undefined;
    const raw = Buffer.from(file.content, file.encoding === 'base64' ? 'base64' : 'utf8').toString('utf8');
    return JSON.parse(raw) as NewsArticle;
  } catch {
    return undefined;
  }
}

export interface PublishResult {
  branch: string;
  prNumber: number;
  merged: boolean;
  articleId: string;
  pruned: string[];
}

/**
 * Commits the generated article (and prunes stale files past MAX_ARTICLES) onto
 * a new branch via the GitHub Git Data API, opens a PR, and merges it once
 * commit check runs (e.g. Cloudflare Pages preview) finish.
 */
export async function publishArticleViaPr(
  cfg: GitHubAuthConfig,
  token: string,
  article: NewsArticle,
  existingFiles: ContentEntry[]
): Promise<PublishResult> {
  const ref = await ghFetch<{ object: { sha: string } }>(
    `/repos/${cfg.repository}/git/ref/heads/${encodeURIComponent(cfg.baseBranch)}`,
    token
  );
  const baseSha = ref.object.sha;

  const baseCommit = await ghFetch<{ tree: { sha: string } }>(
    `/repos/${cfg.repository}/git/commits/${baseSha}`,
    token
  );

  const blob = await ghFetch<{ sha: string }>(
    `/repos/${cfg.repository}/git/blobs`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        content: JSON.stringify(article, null, 2) + '\n',
        encoding: 'utf-8',
      }),
    }
  );

  const newFilePath = `${NEWS_DIR_PATH}/${article.id}.json`;
  const staleFiles = existingFiles.slice(Math.max(0, MAX_ARTICLES - 1));

  const treeEntries: Array<{
    path: string;
    mode: '100644';
    type: 'blob';
    sha: string | null;
  }> = [
    { path: newFilePath, mode: '100644', type: 'blob', sha: blob.sha },
    ...staleFiles.map((f) => ({
      path: f.path,
      mode: '100644' as const,
      type: 'blob' as const,
      sha: null,
    })),
  ];

  const tree = await ghFetch<{ sha: string }>(
    `/repos/${cfg.repository}/git/trees`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        base_tree: baseCommit.tree.sha,
        tree: treeEntries,
      }),
    }
  );

  const commit = await ghFetch<{ sha: string }>(
    `/repos/${cfg.repository}/git/commits`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        message: `chore: add weekly metals news for ${article.date}`,
        tree: tree.sha,
        parents: [baseSha],
      }),
    }
  );

  const branch = `news/weekly-${article.id}`;
  await ghFetch(
    `/repos/${cfg.repository}/git/refs`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        ref: `refs/heads/${branch}`,
        sha: commit.sha,
      }),
    }
  );

  const pr = await ghFetch<{ number: number }>(
    `/repos/${cfg.repository}/pulls`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        title: `chore: weekly metals news for ${article.date}`,
        head: branch,
        base: cfg.baseBranch,
        body: 'Automated weekly precious-metals news article generated by the backend news scheduler.',
      }),
    }
  );

  const merged = await waitAndMergePr(cfg, token, pr.number, branch);

  return {
    branch,
    prNumber: pr.number,
    merged,
    articleId: article.id,
    pruned: staleFiles.map((f) => f.name),
  };
}

async function waitAndMergePr(
  cfg: GitHubAuthConfig,
  token: string,
  prNumber: number,
  branch: string
): Promise<boolean> {
  // Poll up to 15 minutes (60s intervals) so Cloudflare Pages checks settle
  // before merging with the bypass token — zero GitHub Actions minutes used.
  for (let attempt = 1; attempt <= 15; attempt++) {
    try {
      const prJson = await ghFetch<{
        mergeable_state?: string;
        head?: { sha?: string };
      }>(`/repos/${cfg.repository}/pulls/${prNumber}`, token);

      if (prJson.mergeable_state === 'dirty') {
        console.warn(`[news] PR #${prNumber} has merge conflicts; leaving open.`);
        return false;
      }

      const headSha = prJson.head?.sha;
      if (headSha) {
        const checks = await ghFetch<{
          check_runs?: Array<{ status?: string; conclusion?: string | null }>;
        }>(`/repos/${cfg.repository}/commits/${headSha}/check-runs`, token);

        const runs = checks.check_runs ?? [];
        const running = runs.filter((r) => r.status !== 'completed').length;
        const failed = runs.filter(
          (r) =>
            r.conclusion !== null &&
            r.conclusion !== undefined &&
            !['success', 'neutral', 'skipped'].includes(r.conclusion)
        ).length;

        if (failed > 0) {
          console.warn(`[news] PR #${prNumber} has a failing check; leaving open.`);
          return false;
        }

        // Wait if checks exist and are still running, or on attempt 1 before Cloudflare registers its check.
        if (running > 0 || (runs.length === 0 && attempt < 2)) {
          await new Promise((r) => setTimeout(r, 60_000));
          continue;
        }
      }

      await ghFetch(`/repos/${cfg.repository}/pulls/${prNumber}/merge`, token, {
        method: 'PUT',
        body: JSON.stringify({ merge_method: 'squash' }),
      });
      console.log(`[news] Merged PR #${prNumber}`);

      await ghFetch(
        `/repos/${cfg.repository}/git/refs/heads/${encodeURIComponent(branch)}`,
        token,
        { method: 'DELETE' }
      ).catch(() => {});

      return true;
    } catch (err) {
      console.warn(`[news] Merge attempt ${attempt} for PR #${prNumber} failed:`, err);
      if (attempt < 15) await new Promise((r) => setTimeout(r, 60_000));
    }
  }

  console.warn(`[news] Could not auto-merge PR #${prNumber}; leaving open.`);
  return false;
}
