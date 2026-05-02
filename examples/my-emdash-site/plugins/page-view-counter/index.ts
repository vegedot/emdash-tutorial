import { definePlugin } from 'emdash/plugin';

export default definePlugin({
  name: 'page-view-counter',
  version: '1.0.0',
  description: 'ページビューを KV に記録し、統計 API を提供するプラグイン',

  capabilities: {
    kv: ['read', 'write'],
  },

  settings: {
    enabled: {
      type: 'boolean',
      default: true,
      label: 'カウントを有効にする',
    },
    excludePaths: {
      type: 'string',
      default: '/api/*,/_emdash/*',
      label: '除外するパス（カンマ区切り、* はワイルドカード）',
    },
  },

  hooks: {
    async onPageView(ctx, event) {
      const settings = await ctx.settings.get();
      if (!settings.enabled) return;

      const excluded = settings.excludePaths
        .split(',')
        .map((p: string) => p.trim())
        .some((pattern: string) => matchPath(pattern, event.path));

      if (excluded) return;

      const today = new Date().toISOString().split('T')[0];
      const key = `pageview:${today}:${event.path}`;

      const current = Number(await ctx.kv.get(key) ?? '0');
      await ctx.kv.put(key, String(current + 1), {
        expirationTtl: 60 * 60 * 24 * 90,
      });
    },
  },

  apiRoutes: {
    'GET /stats': async (ctx, request) => {
      const url = new URL(request.url);
      const days = Number(url.searchParams.get('days') ?? '7');

      const stats: Record<string, number> = {};

      for (let i = 0; i < days; i++) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        const day = date.toISOString().split('T')[0];

        const listed = await ctx.kv.list({ prefix: `pageview:${day}:` });
        let dayTotal = 0;

        for (const key of listed.keys) {
          const count = Number(await ctx.kv.get(key.name) ?? '0');
          dayTotal += count;
        }

        stats[day] = dayTotal;
      }

      return Response.json(stats);
    },

    'GET /popular': async (ctx, request) => {
      const url = new URL(request.url);
      const days = Number(url.searchParams.get('days') ?? '30');

      const pathCounts: Record<string, number> = {};

      for (let i = 0; i < days; i++) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        const day = date.toISOString().split('T')[0];

        const listed = await ctx.kv.list({ prefix: `pageview:${day}:` });

        for (const key of listed.keys) {
          const path = key.name.replace(`pageview:${day}:`, '');
          const count = Number(await ctx.kv.get(key.name) ?? '0');
          pathCounts[path] = (pathCounts[path] ?? 0) + count;
        }
      }

      const sorted = Object.entries(pathCounts)
        .sort(([, a], [, b]) => b - a)
        .slice(0, 10)
        .map(([path, count]) => ({ path, count }));

      return Response.json(sorted);
    },
  },

  adminWidget: './admin-widget.astro',
});

function matchPath(pattern: string, path: string): boolean {
  const regex = new RegExp(
    '^' + pattern.replace(/\*/g, '.*').replace(/\?/g, '.') + '$'
  );
  return regex.test(path);
}
