# 第5章: Dynamic Workers プラグイン開発

## 5.1 プラグインシステムの概念

### WordPress のプラグイン問題

WordPress では全プラグインが同一プロセスで動作します：

```
WordPress プロセス
├── WordPress コア（全権限）
├── プラグイン A（全権限 ← 危険！）
├── プラグイン B（全権限 ← 危険！）
└── プラグイン C（全権限 ← 危険！）
```

悪意あるプラグインや脆弱なプラグインが1つあるだけで、データベース全体が侵害されます。

### EmDash の解決策: Dynamic Workers

```
EmDash Worker（コア）
├── プラグイン A → Dynamic Worker A（宣言した権限のみ）
├── プラグイン B → Dynamic Worker B（宣言した権限のみ）
└── プラグイン C → Dynamic Worker C（宣言した権限のみ）
```

各プラグインは完全に分離されたサンドボックス（Dynamic Worker）で実行されます。

## 5.2 最初のプラグインを作る

ページビューを記録するシンプルなアナリティクスプラグインを作ります。

### ディレクトリ構造

```
plugins/
└── page-view-counter/
    ├── package.json
    ├── index.ts           # プラグインのエントリーポイント
    └── admin-widget.astro # 管理画面ウィジェット（オプション）
```

### package.json

```json
{
  "name": "@my-site/page-view-counter",
  "version": "1.0.0",
  "type": "module",
  "main": "./index.ts"
}
```

### プラグインの実装

`plugins/page-view-counter/index.ts`:

```typescript
import { definePlugin } from 'emdash/plugin';

export default definePlugin({
  // プラグインのメタ情報
  name: 'page-view-counter',
  version: '1.0.0',
  description: 'ページビューを記録するプラグイン',
  
  // 必要な権限を明示的に宣言
  // ← これ以外の操作は一切できない（サンドボックス）
  capabilities: {
    kv: ['read', 'write'],    // KV への読み書き
    database: ['read'],       // DB の読み取りのみ（書き込みは不要）
  },
  
  // 設定スキーマ（管理画面で設定可能）
  settings: {
    enabled: {
      type: 'boolean',
      default: true,
      label: 'カウントを有効にする',
    },
    excludePaths: {
      type: 'string',
      default: '/api/*,/_emdash/*',
      label: '除外するパス（カンマ区切り）',
    },
  },
  
  // フック: ページが表示されるたびに実行
  hooks: {
    async onPageView(ctx, event) {
      const settings = await ctx.settings.get();
      if (!settings.enabled) return;
      
      // 除外パスをチェック
      const excluded = settings.excludePaths
        .split(',')
        .map(p => p.trim())
        .some(pattern => matchPath(pattern, event.path));
      
      if (excluded) return;
      
      // 今日のカウントキー
      const today = new Date().toISOString().split('T')[0];
      const key = `pageview:${today}:${event.path}`;
      
      // アトミックにインクリメント
      const current = Number(await ctx.kv.get(key) ?? '0');
      await ctx.kv.put(key, String(current + 1), {
        expirationTtl: 60 * 60 * 24 * 90,  // 90日保持
      });
    },
  },
  
  // API ルート: /api/plugins/page-view-counter/*
  apiRoutes: {
    'GET /stats': async (ctx, request) => {
      const url = new URL(request.url);
      const days = Number(url.searchParams.get('days') ?? '7');
      
      const stats: Record<string, number> = {};
      
      // 過去 N 日分のデータを集計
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
      
      // 人気順にソート
      const sorted = Object.entries(pathCounts)
        .sort(([, a], [, b]) => b - a)
        .slice(0, 10)
        .map(([path, count]) => ({ path, count }));
      
      return Response.json(sorted);
    },
  },
  
  // 管理画面ダッシュボードウィジェット
  adminWidget: './admin-widget.astro',
});

// パスマッチングのヘルパー
function matchPath(pattern: string, path: string): boolean {
  const regex = new RegExp(
    '^' + pattern.replace(/\*/g, '.*').replace(/\?/g, '.') + '$'
  );
  return regex.test(path);
}
```

### 管理画面ウィジェット

`plugins/page-view-counter/admin-widget.astro`:

```astro
---
// このコンポーネントは管理画面のダッシュボードに表示される
const response = await fetch('/api/plugins/page-view-counter/stats?days=7');
const stats = await response.json();

const labels = Object.keys(stats).reverse();
const values = Object.values(stats).reverse() as number[];
const total = values.reduce((a, b) => a + b, 0);
---

<div class="widget">
  <h3>ページビュー（過去7日間）</h3>
  <p class="total">合計: <strong>{total.toLocaleString()}</strong></p>
  
  <div class="chart">
    {labels.map((day, i) => (
      <div class="bar-row">
        <span class="label">{day.slice(5)}</span>
        <div 
          class="bar" 
          style={`width: ${(values[i] / Math.max(...values)) * 100}%`}
        />
        <span class="count">{values[i]}</span>
      </div>
    ))}
  </div>
</div>

<style>
  .widget {
    background: white;
    border-radius: 8px;
    padding: 1.5rem;
    box-shadow: 0 1px 3px rgba(0,0,0,0.1);
  }
  .total { color: #666; margin-bottom: 1rem; }
  .chart { display: flex; flex-direction: column; gap: 0.5rem; }
  .bar-row { display: flex; align-items: center; gap: 0.5rem; }
  .label { width: 40px; font-size: 0.8rem; color: #888; }
  .bar { height: 20px; background: #4f46e5; border-radius: 3px; min-width: 4px; }
  .count { font-size: 0.85rem; color: #555; }
</style>
```

## 5.3 プラグインを astro.config.mjs に登録

```javascript
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import emdash from 'emdash';

export default defineConfig({
  output: 'server',
  adapter: cloudflare(),
  
  integrations: [
    emdash({
      siteName: 'My EmDash Site',
      
      plugins: [
        './plugins/page-view-counter',  // 作ったプラグインを追加
      ],
      
      database: {
        type: 'cloudflare-d1',
        binding: 'DB',
      },
      storage: {
        type: 'cloudflare-r2',
        binding: 'MEDIA',
      },
    }),
  ],
});
```

## 5.4 プラグインのライフサイクル

```
プラグインのライフサイクル:

1. onInstall    - プラグインがインストールされたとき
2. onActivate   - プラグインが有効化されたとき
3. onPageView   - ページが表示されるたびに
4. onBeforePost - 投稿が保存される前に
5. onAfterPost  - 投稿が保存された後に
6. onDeactivate - プラグインが無効化されたとき
7. onUninstall  - プラグインがアンインストールされたとき
```

```typescript
export default definePlugin({
  name: 'lifecycle-demo',
  capabilities: { kv: ['read', 'write'] },
  
  hooks: {
    async onInstall(ctx) {
      // 初期データのセットアップ
      await ctx.kv.put('initialized', 'true');
      console.log('プラグインがインストールされました');
    },
    
    async onBeforePost(ctx, post) {
      // 投稿を保存前に変換（例: スラグの自動生成）
      if (!post.slug) {
        post.slug = post.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
      }
      return post;  // 変換後の投稿を返す
    },
    
    async onAfterPost(ctx, post) {
      // キャッシュの無効化など
      await ctx.kv.delete(`cache:posts:${post.slug}`);
    },
  },
});
```

## 5.5 より複雑なプラグイン: SEO Optimizer

```typescript
import { definePlugin } from 'emdash/plugin';

export default definePlugin({
  name: 'seo-optimizer',
  version: '1.0.0',
  description: 'SEO メタデータを自動生成',
  
  capabilities: {
    database: ['read', 'write'],
    kv: ['read', 'write'],
  },
  
  settings: {
    defaultOgImage: {
      type: 'string',
      default: '/default-og.png',
      label: 'デフォルト OGP 画像',
    },
    twitterHandle: {
      type: 'string',
      default: '',
      label: 'Twitter ハンドル名（@なし）',
    },
  },
  
  hooks: {
    async onBeforePost(ctx, post) {
      // メタディスクリプションの自動生成
      if (!post.meta?.description) {
        // 本文の最初の 160 文字を使用
        const plainText = post.body
          .replace(/<[^>]+>/g, '')  // HTMLタグを除去
          .slice(0, 160)
          .trim();
        
        post.meta = {
          ...post.meta,
          description: plainText + (plainText.length === 160 ? '...' : ''),
        };
      }
      
      return post;
    },
    
    async onAfterPost(ctx, post) {
      // サイトマップの更新フラグを立てる
      await ctx.kv.put('sitemap:needs-update', 'true');
    },
  },
  
  // カスタム管理画面ページ
  adminPages: {
    '/seo-dashboard': {
      title: 'SEO ダッシュボード',
      component: './admin-seo-dashboard.astro',
    },
  },
  
  // Astro の head に要素を追加
  injectHead: async (ctx, page) => {
    const settings = await ctx.settings.get();
    const post = page.props?.post;
    
    const description = post?.meta?.description ?? '';
    const ogImage = post?.meta?.ogImage ?? settings.defaultOgImage;
    const title = post?.title ?? page.title;
    
    return [
      `<meta property="og:title" content="${escapeHtml(title)}" />`,
      `<meta property="og:description" content="${escapeHtml(description)}" />`,
      `<meta property="og:image" content="${ogImage}" />`,
      `<meta name="twitter:card" content="summary_large_image" />`,
      settings.twitterHandle
        ? `<meta name="twitter:site" content="@${settings.twitterHandle}" />`
        : '',
    ].filter(Boolean).join('\n');
  },
});

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
```

## 5.6 プラグインのデバッグ

```bash
# 開発サーバーでプラグインのログを確認
pnpm dev

# プラグインのログは Worker のコンソールに出力される
# ブラウザの DevTools → Console でも確認可能
```

### プラグインのテスト

```typescript
// plugins/page-view-counter/index.test.ts
import { describe, it, expect, vi } from 'vitest';
import { createPluginTestContext } from 'emdash/testing';
import plugin from './index';

describe('page-view-counter', () => {
  it('ページビューをカウントする', async () => {
    const ctx = createPluginTestContext(plugin);
    
    // ページビューイベントをシミュレート
    await plugin.hooks.onPageView(ctx, { path: '/blog/hello-world' });
    await plugin.hooks.onPageView(ctx, { path: '/blog/hello-world' });
    
    // 統計を確認
    const stats = await ctx.kv.get(`pageview:${new Date().toISOString().split('T')[0]}:/blog/hello-world`);
    expect(Number(stats)).toBe(2);
  });
  
  it('除外パスはカウントしない', async () => {
    const ctx = createPluginTestContext(plugin, {
      settings: { excludePaths: '/api/*,/_emdash/*' }
    });
    
    await plugin.hooks.onPageView(ctx, { path: '/api/posts' });
    
    const today = new Date().toISOString().split('T')[0];
    const count = await ctx.kv.get(`pageview:${today}:/api/posts`);
    expect(count).toBeNull();
  });
});
```

```bash
# テストを実行
pnpm test
```

---

[← 第4章に戻る](./04-cloudflare-services.md) | [次の章へ → 第6章: Cloudflare Workers へのデプロイ](./06-deployment.md)
