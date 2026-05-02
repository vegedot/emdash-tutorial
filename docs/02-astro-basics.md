# 第2章: Astro フレームワーク入門

## 2.1 Astro プロジェクトの作成

### 新規プロジェクト作成

```bash
# create-astro で新規プロジェクトを作成
pnpm create astro@latest my-astro-site

# 対話形式でオプションを選択
# ✔ Where should we create your new project? › my-astro-site
# ✔ How would you like to start your new project? › A basic, minimal starter
# ✔ Install dependencies? › Yes
# ✔ Initialize a new git repository? › Yes
```

### ディレクトリ構造

```
my-astro-site/
├── src/
│   ├── pages/          # ルーティング（ファイルベース）
│   │   └── index.astro
│   ├── layouts/        # 共通レイアウト
│   └── components/     # 再利用可能なコンポーネント
├── public/             # 静的ファイル（そのまま配信）
├── astro.config.mjs    # Astro の設定
└── package.json
```

### 開発サーバーの起動

```bash
cd my-astro-site
pnpm dev
# → http://localhost:4321 で起動
```

## 2.2 Astro コンポーネントの基礎

### .astro ファイルの構造

```astro
---
// フロントマター: サーバーサイドのみで実行
// TypeScript が使用可能
import type { Post } from '../types';

const title = "Hello, Astro!";
const posts: Post[] = [
  { id: 1, title: "最初の投稿", body: "こんにちは" },
  { id: 2, title: "2つ目の投稿", body: "Astroは最高" },
];
---

<!-- テンプレート: JSX に似た構文 -->
<html lang="ja">
  <head>
    <meta charset="UTF-8" />
    <title>{title}</title>
  </head>
  <body>
    <h1>{title}</h1>
    
    <!-- 条件分岐 -->
    {posts.length > 0 ? (
      <ul>
        {posts.map(post => (
          <li key={post.id}>
            <strong>{post.title}</strong>: {post.body}
          </li>
        ))}
      </ul>
    ) : (
      <p>投稿がありません</p>
    )}
  </body>
</html>

<!-- スタイル: デフォルトでスコープ付き（他のコンポーネントに漏れない） -->
<style>
  h1 {
    color: navy;
    font-size: 2rem;
  }
</style>
```

### コンポーネントの作成と再利用

`src/components/Card.astro`:

```astro
---
// Props の型定義
interface Props {
  title: string;
  description: string;
  href?: string;
}

const { title, description, href = "#" } = Astro.props;
---

<article class="card">
  <h2><a href={href}>{title}</a></h2>
  <p>{description}</p>
</article>

<style>
  .card {
    border: 1px solid #ddd;
    border-radius: 8px;
    padding: 1rem;
    margin: 0.5rem;
  }
  .card:hover {
    box-shadow: 0 4px 8px rgba(0,0,0,0.1);
  }
</style>
```

`src/pages/index.astro` で使用:

```astro
---
import Card from '../components/Card.astro';
---

<html>
  <body>
    <Card 
      title="EmDash チュートリアル"
      description="Astro + Cloudflare の学習"
      href="/chapter1"
    />
  </body>
</html>
```

## 2.3 ファイルベースルーティング

Astro は `src/pages/` のファイル構造が URL になります。

```
src/pages/
├── index.astro          → /
├── about.astro          → /about
├── blog/
│   ├── index.astro      → /blog
│   └── [slug].astro     → /blog/:slug （動的ルート）
└── api/
    └── posts.ts         → /api/posts （APIエンドポイント）
```

### 動的ルート（SSG モード）

`src/pages/blog/[slug].astro`:

```astro
---
export async function getStaticPaths() {
  // ビルド時に全パスを生成
  const posts = await fetch('https://api.example.com/posts')
    .then(r => r.json());
  
  return posts.map(post => ({
    params: { slug: post.slug },
    props: { post },
  }));
}

const { post } = Astro.props;
---

<html>
  <body>
    <h1>{post.title}</h1>
    <div set:html={post.content} />
  </body>
</html>
```

### APIエンドポイント（SSR モード）

`src/pages/api/posts.ts`:

```typescript
import type { APIRoute } from 'astro';

export const GET: APIRoute = async ({ request, locals }) => {
  // locals に Cloudflare Bindings が入る（後述）
  const posts = await locals.runtime.env.DB
    .prepare('SELECT * FROM posts ORDER BY created_at DESC')
    .all();
  
  return Response.json(posts.results);
};

export const POST: APIRoute = async ({ request, locals }) => {
  const body = await request.json();
  
  await locals.runtime.env.DB
    .prepare('INSERT INTO posts (title, body) VALUES (?, ?)')
    .bind(body.title, body.body)
    .run();
  
  return Response.json({ success: true }, { status: 201 });
};
```

## 2.4 レイアウトの作成

`src/layouts/BaseLayout.astro`:

```astro
---
interface Props {
  title: string;
  description?: string;
}

const { title, description = "EmDash チュートリアルサイト" } = Astro.props;
---

<!DOCTYPE html>
<html lang="ja">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="description" content={description} />
    <title>{title} | My EmDash Site</title>
    <link rel="stylesheet" href="/styles/global.css" />
  </head>
  <body>
    <header>
      <nav>
        <a href="/">ホーム</a>
        <a href="/blog">ブログ</a>
        <a href="/_emdash/admin">管理画面</a>
      </nav>
    </header>
    
    <main>
      <slot />  <!-- ここに子コンテンツが挿入される -->
    </main>
    
    <footer>
      <p>Powered by EmDash + Astro + Cloudflare Workers</p>
    </footer>
  </body>
</html>
```

使用例:

```astro
---
import BaseLayout from '../layouts/BaseLayout.astro';
---

<BaseLayout title="ブログ" description="最新の投稿一覧">
  <h1>ブログ</h1>
  <!-- ここが <slot /> に入る -->
</BaseLayout>
```

## 2.5 Cloudflare アダプターの追加

Astro を Cloudflare Workers で動かすには `@astrojs/cloudflare` アダプターが必要です。

> **注意**: 2026 年現在、`@astrojs/cloudflare` は Cloudflare **Workers** のみをサポートしています。
> Cloudflare Pages への直接デプロイは非推奨となりました。

```bash
# Cloudflare アダプターを追加
pnpm astro add cloudflare
```

`astro.config.mjs` が自動的に更新されます:

```javascript
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';

export default defineConfig({
  output: 'server',  // SSR モードを有効化
  adapter: cloudflare(),
});
```

### TypeScript 型の設定

`src/env.d.ts`:

```typescript
/// <reference path="../.astro/types.d.ts" />
/// <reference types="astro/client" />

type Runtime = import("@astrojs/cloudflare").Runtime<Env>;

declare namespace App {
  interface Locals extends Runtime {}
}
```

`wrangler.jsonc`:

```jsonc
{
  "name": "my-emdash-site",
  "compatibility_date": "2025-01-01",
  "compatibility_flags": ["nodejs_compat"],
  "main": "dist/_worker.js",
  "assets": {
    "directory": "dist"
  },
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "my-emdash-db",
      "database_id": "YOUR_DATABASE_ID"  // 後で設定
    }
  ],
  "r2_buckets": [
    {
      "binding": "MEDIA",
      "bucket_name": "my-emdash-media"
    }
  ],
  "kv_namespaces": [
    {
      "binding": "CACHE",
      "id": "YOUR_KV_ID"  // 後で設定
    }
  ]
}
```

### Cloudflare Bindings へのアクセス

Astro コンポーネント内での使用:

```astro
---
// Cloudflare D1 へのアクセス
const { DB } = Astro.locals.runtime.env;
const result = await DB
  .prepare('SELECT * FROM posts LIMIT 10')
  .all();
const posts = result.results;
---

<ul>
  {posts.map(post => (
    <li>{post.title}</li>
  ))}
</ul>
```

## 2.6 コンテンツコレクション（オプション）

Markdown ファイルを型安全に管理する機能です。

`src/content/config.ts`:

```typescript
import { defineCollection, z } from 'astro:content';

const blogCollection = defineCollection({
  type: 'content',
  schema: z.object({
    title: z.string(),
    publishDate: z.date(),
    tags: z.array(z.string()).default([]),
    draft: z.boolean().default(false),
  }),
});

export const collections = {
  blog: blogCollection,
};
```

`src/content/blog/hello-world.md`:

```markdown
---
title: "はじめての投稿"
publishDate: 2026-04-01
tags: ["astro", "cloudflare"]
---

# はじめての投稿

EmDash チュートリアルへようこそ！
```

コレクションの使用:

```astro
---
import { getCollection } from 'astro:content';

const posts = await getCollection('blog', ({ data }) => {
  return !data.draft;  // 下書きを除外
});

// 日付順でソート
posts.sort((a, b) => b.data.publishDate.valueOf() - a.data.publishDate.valueOf());
---
```

---

[← 第1章に戻る](./01-introduction.md) | [次の章へ → 第3章: EmDash のセットアップ](./03-emdash-setup.md)
