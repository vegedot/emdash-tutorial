# 第3章: EmDash のセットアップ

## 3.1 EmDash とは（再確認）

EmDash は Astro の **インテグレーション**（アドオン）として動作します。既存の Astro プロジェクトに追加するだけで、以下が手に入ります：

- **管理画面** (`/_emdash/admin`)
- **REST API** (`/api/emdash/*`)
- **認証システム**（JWT ベース）
- **メディアライブラリ**
- **プラグインシステム**（Dynamic Workers）

## 3.2 プロジェクトの作成

### 方法1: EmDash テンプレートを使用（推奨）

```bash
# Cloudflare 公式テンプレートから作成
pnpm create cloudflare@latest my-emdash-site \
  --template emdash-cms/emdash/demos/cloudflare

cd my-emdash-site
pnpm install
```

### 方法2: 既存の Astro プロジェクトに追加

```bash
# EmDash の Cloudflare アダプターをインストール
pnpm add emdash @emdash/cloudflare

# Astro の Cloudflare アダプターも必要
pnpm astro add cloudflare
```

## 3.3 プロジェクト構成

EmDash テンプレートを使うと以下の構成になります：

```
my-emdash-site/
├── src/
│   ├── pages/
│   │   ├── index.astro        # フロントページ（カスタマイズ可）
│   │   └── blog/
│   │       └── [slug].astro   # ブログ記事ページ
│   ├── layouts/
│   │   └── Layout.astro
│   └── env.d.ts               # 型定義
├── plugins/                   # カスタムプラグイン置き場
├── public/
├── astro.config.mjs
├── wrangler.jsonc             # Cloudflare Workers 設定
├── .assetsignore              # Workers に含めないファイル
└── package.json
```

## 3.4 astro.config.mjs の設定

```javascript
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import emdash from 'emdash';

export default defineConfig({
  output: 'server',
  adapter: cloudflare(),
  
  integrations: [
    emdash({
      // EmDash の設定
      siteName: 'My EmDash Site',
      adminPath: '/_emdash/admin',  // 管理画面のパス
      
      // 使用するプラグイン
      plugins: [
        // './plugins/my-first-plugin'  // 後で追加
      ],
      
      // データベース設定（D1 を使用）
      database: {
        type: 'cloudflare-d1',
        binding: 'DB',  // wrangler.jsonc の binding 名と一致させる
      },
      
      // メディアストレージ設定（R2 を使用）
      storage: {
        type: 'cloudflare-r2',
        binding: 'MEDIA',
      },
    }),
  ],
});
```

## 3.5 Cloudflare D1 データベースの作成

D1 はCloudflare のサーバーレス SQLite データベースです。

```bash
# D1 データベースを作成
wrangler d1 create my-emdash-db

# 出力例:
# ✅ Successfully created DB 'my-emdash-db'
# 
# [[d1_databases]]
# binding = "DB"
# database_name = "my-emdash-db"
# database_id = "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"  ← これをコピー
```

`wrangler.jsonc` を更新:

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
      "database_id": "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"  // ← コピーした ID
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
      "binding": "EMDASH_KV",
      "id": "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"  // ← 後で追加
    }
  ]
}
```

## 3.6 Cloudflare R2 バケットの作成

R2 は Cloudflare のオブジェクトストレージ（AWS S3 互換）です。

```bash
# R2 バケットを作成
wrangler r2 bucket create my-emdash-media

# ✅ Created bucket 'my-emdash-media'
```

## 3.7 Cloudflare KV の作成

KV は設定やキャッシュの保存に使います。

```bash
# KV ネームスペースを作成
wrangler kv namespace create EMDASH_KV

# 出力の id を wrangler.jsonc の id に設定
```

## 3.8 開発サーバーの起動

```bash
pnpm dev
```

**内部で何が起きているか**:

1. Astro が Cloudflare Workers の本番と同等のランタイム（`workerd`）を起動
2. EmDash がデータベースへの接続を確認
3. 初回リクエスト時にマイグレーションが自動実行（テーブル作成）
4. ローカルで Workers・D1・R2・KV のすべてが使用可能

```
$ pnpm dev
[EmDash] Running database migrations...
[EmDash] ✅ Migrations complete (3 new migrations applied)
[EmDash] Admin panel available at: http://localhost:4321/_emdash/admin
 
 astro  v6.5.0 started in 412ms
  🚀  http://localhost:4321/
```

## 3.9 管理画面の初期設定

ブラウザで `http://localhost:4321/_emdash/admin` を開きます。

### 初回セットアップ手順

1. **管理者アカウントの作成**
   ```
   メールアドレス: admin@example.com
   パスワード: （8文字以上）
   サイト名: My EmDash Site
   ```

2. **ダッシュボードの確認**
   - 投稿管理
   - メディアライブラリ
   - プラグイン設定
   - サイト設定

3. **最初の投稿を作成**
   - 「新規投稿」をクリック
   - タイトルと本文を入力
   - 「公開」ボタンで公開

## 3.10 EmDash の主要 API

EmDash は REST API を自動生成します。

### 投稿の取得

```typescript
// GET /api/emdash/posts
const response = await fetch('/api/emdash/posts?limit=10&status=published');
const { posts, total } = await response.json();

// 型定義
interface Post {
  id: number;
  title: string;
  slug: string;
  body: string;
  status: 'draft' | 'published';
  author: { id: number; name: string };
  createdAt: string;
  updatedAt: string;
}
```

### 個別投稿の取得

```typescript
// GET /api/emdash/posts/:slug
const response = await fetch('/api/emdash/posts/hello-world');
const post = await response.json();
```

### 認証が必要な操作

```typescript
// JWT トークンを取得
const loginResponse = await fetch('/api/emdash/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    email: 'admin@example.com',
    password: 'your-password',
  }),
});
const { token } = await loginResponse.json();

// 認証が必要な API の呼び出し
const response = await fetch('/api/emdash/posts', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`,
  },
  body: JSON.stringify({
    title: '新しい投稿',
    body: 'こんにちは！',
    status: 'published',
  }),
});
```

## 3.11 フロントエンドでの記事表示

`src/pages/blog/[slug].astro`:

```astro
---
import BaseLayout from '../../layouts/BaseLayout.astro';

const { slug } = Astro.params;

// EmDash API から記事を取得
const response = await fetch(
  `${Astro.url.origin}/api/emdash/posts/${slug}`
);

if (!response.ok) {
  return Astro.redirect('/404');
}

const post = await response.json();
---

<BaseLayout title={post.title}>
  <article>
    <h1>{post.title}</h1>
    <time datetime={post.createdAt}>
      {new Date(post.createdAt).toLocaleDateString('ja-JP')}
    </time>
    <div class="content" set:html={post.body} />
  </article>
</BaseLayout>

<style>
  article {
    max-width: 800px;
    margin: 0 auto;
    padding: 2rem;
  }
  
  .content {
    line-height: 1.8;
    font-size: 1.1rem;
  }
</style>
```

---

[← 第2章に戻る](./02-astro-basics.md) | [次の章へ → 第4章: Cloudflare D1・R2・KV の活用](./04-cloudflare-services.md)
