# 第4章: Cloudflare D1・R2・KV の活用

## 4.1 Cloudflare D1 - SQLite データベース

D1 は Cloudflare のサーバーレス SQLite データベースです。EmDash はデータの永続化に D1 を使います。

### D1 の特徴

- **SQLite 互換** - 標準的な SQL が使える
- **エッジ近くで実行** - 低レイテンシー
- **自動レプリケーション** - 読み取りは複数リージョンにレプリカ
- **無料枠** - 1日 500万行の読み取り、10万行の書き込みまで無料

### ローカル開発での D1

開発中は Wrangler が SQLite のローカルファイルを作成します：

```bash
# ローカルの D1 ファイルを確認
ls .wrangler/state/v3/d1/
# → my-emdash-db.sqlite
```

### Astro からの D1 アクセス

```typescript
// src/pages/api/posts.ts
import type { APIRoute } from 'astro';

export const GET: APIRoute = async ({ locals, url }) => {
  const { DB } = locals.runtime.env;
  
  const page = Number(url.searchParams.get('page') ?? '1');
  const limit = 10;
  const offset = (page - 1) * limit;
  
  // 投稿一覧を取得
  const { results: posts } = await DB
    .prepare(`
      SELECT 
        p.id, p.title, p.slug, p.excerpt,
        p.created_at, u.name as author_name
      FROM posts p
      JOIN users u ON p.author_id = u.id
      WHERE p.status = 'published'
      ORDER BY p.created_at DESC
      LIMIT ? OFFSET ?
    `)
    .bind(limit, offset)
    .all();
  
  // 総件数
  const { results: [{ count }] } = await DB
    .prepare("SELECT COUNT(*) as count FROM posts WHERE status = 'published'")
    .all();
  
  return Response.json({
    posts,
    total: count,
    page,
    totalPages: Math.ceil(count / limit),
  });
};
```

### D1 のマイグレーション管理

EmDash は自動マイグレーションをサポートしていますが、カスタムテーブルを追加する場合は手動で管理します。

`migrations/0001_create_comments.sql`:

```sql
-- コメントテーブルの作成
CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL,
  author_name TEXT NOT NULL,
  author_email TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'spam')),
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
);

CREATE INDEX idx_comments_post_id ON comments(post_id);
CREATE INDEX idx_comments_status ON comments(status);
```

マイグレーションの実行:

```bash
# ローカルに適用
wrangler d1 execute my-emdash-db --local --file=migrations/0001_create_comments.sql

# 本番に適用
wrangler d1 execute my-emdash-db --file=migrations/0001_create_comments.sql
```

### D1 の高度な使い方: バッチ操作

```typescript
// 複数のクエリを1回のラウンドトリップで実行
const [posts, categories, tags] = await DB.batch([
  DB.prepare('SELECT * FROM posts WHERE status = ? LIMIT 10').bind('published'),
  DB.prepare('SELECT * FROM categories'),
  DB.prepare('SELECT * FROM tags'),
]);
```

### D1 の Kysely インテグレーション

EmDash は内部で **Kysely**（TypeScript SQL クエリビルダー）を使っています。カスタム開発でも使えます：

```typescript
import { Kysely } from 'kysely';
import { D1Dialect } from 'kysely-d1';

// 型定義
interface Database {
  posts: {
    id: number;
    title: string;
    slug: string;
    body: string;
    status: 'draft' | 'published';
    author_id: number;
    created_at: string;
  };
  comments: {
    id: number;
    post_id: number;
    author_name: string;
    body: string;
    status: 'pending' | 'approved' | 'spam';
    created_at: string;
  };
}

// DB インスタンスの作成
function createDB(d1: D1Database) {
  return new Kysely<Database>({
    dialect: new D1Dialect({ database: d1 }),
  });
}

// 型安全なクエリ
const posts = await createDB(env.DB)
  .selectFrom('posts')
  .select(['id', 'title', 'slug', 'created_at'])
  .where('status', '=', 'published')
  .orderBy('created_at', 'desc')
  .limit(10)
  .execute();
```

---

## 4.2 Cloudflare R2 - オブジェクトストレージ

R2 は AWS S3 互換のオブジェクトストレージです。EmDash はメディアファイルの保存に使います。

### R2 の特徴

- **S3 互換 API** - AWS SDK がそのまま使える
- **エグレス料金ゼロ** - データ転送料が無料
- **大容量対応** - 最大 5TB のオブジェクトを保存可能
- **無料枠** - 10GB ストレージ、100万クラスオペレーション/月

### Astro からの R2 アクセス

```typescript
// src/pages/api/upload.ts
import type { APIRoute } from 'astro';

export const POST: APIRoute = async ({ request, locals }) => {
  const { MEDIA } = locals.runtime.env;
  
  const formData = await request.formData();
  const file = formData.get('file') as File;
  
  if (!file) {
    return Response.json({ error: 'ファイルが必要です' }, { status: 400 });
  }
  
  // ファイルサイズ制限（10MB）
  if (file.size > 10 * 1024 * 1024) {
    return Response.json({ error: 'ファイルは10MB以下にしてください' }, { status: 400 });
  }
  
  // R2 にアップロード
  const key = `uploads/${Date.now()}-${file.name}`;
  await MEDIA.put(key, file.stream(), {
    httpMetadata: {
      contentType: file.type,
    },
    customMetadata: {
      originalName: file.name,
      uploadedAt: new Date().toISOString(),
    },
  });
  
  return Response.json({
    url: `/api/media/${key}`,
    key,
  });
};

// R2 からファイルを返す
export const GET: APIRoute = async ({ params, locals }) => {
  const { MEDIA } = locals.runtime.env;
  const key = params.key as string;
  
  const object = await MEDIA.get(key);
  
  if (!object) {
    return new Response('Not found', { status: 404 });
  }
  
  return new Response(object.body, {
    headers: {
      'Content-Type': object.httpMetadata?.contentType ?? 'application/octet-stream',
      'Cache-Control': 'public, max-age=31536000',  // 1年キャッシュ
      'ETag': object.etag,
    },
  });
};
```

### R2 のライフサイクル管理

```typescript
// 古いファイルの削除（Workers Cron Trigger）
export default {
  async scheduled(event: ScheduledEvent, env: Env) {
    // 30日以上前の一時ファイルを削除
    const threshold = new Date();
    threshold.setDate(threshold.getDate() - 30);
    
    const listed = await env.MEDIA.list({ prefix: 'temp/' });
    
    for (const object of listed.objects) {
      const uploaded = new Date(object.customMetadata?.uploadedAt ?? 0);
      if (uploaded < threshold) {
        await env.MEDIA.delete(object.key);
        console.log(`Deleted old temp file: ${object.key}`);
      }
    }
  }
};
```

---

## 4.3 Cloudflare KV - キーバリューストア

KV はグローバルに分散されたキーバリューストアです。設定値やキャッシュの保存に適しています。

### KV の特徴

- **グローバル分散** - 読み取りは最寄りのエッジで応答
- **結果整合性** - 書き込みは 60 秒以内に全世界に伝播
- **高速読み取り** - レイテンシーは 1ms 以下
- **制限**: 値は最大 25MB、1秒間に書き込みは 1回まで

### Astro からの KV アクセス

```typescript
// src/pages/api/settings.ts
import type { APIRoute } from 'astro';

export const GET: APIRoute = async ({ locals }) => {
  const { EMDASH_KV } = locals.runtime.env;
  
  // サイト設定の取得
  const settings = await EMDASH_KV.get('site:settings', { type: 'json' });
  
  return Response.json(settings ?? {
    siteName: 'My EmDash Site',
    postsPerPage: 10,
    allowComments: true,
  });
};

export const PUT: APIRoute = async ({ request, locals }) => {
  const { EMDASH_KV } = locals.runtime.env;
  
  const settings = await request.json();
  
  // 設定を KV に保存（TTL なし = 永続）
  await EMDASH_KV.put('site:settings', JSON.stringify(settings));
  
  return Response.json({ success: true });
};
```

### KV を使ったキャッシュ戦略

```typescript
// src/pages/api/posts.ts
import type { APIRoute } from 'astro';

export const GET: APIRoute = async ({ locals, url }) => {
  const { DB, EMDASH_KV } = locals.runtime.env;
  
  const cacheKey = `posts:list:${url.search}`;
  
  // キャッシュをチェック
  const cached = await EMDASH_KV.get(cacheKey, { type: 'json' });
  if (cached) {
    return Response.json(cached, {
      headers: { 'X-Cache': 'HIT' },
    });
  }
  
  // DB からデータを取得
  const { results: posts } = await DB
    .prepare('SELECT * FROM posts WHERE status = ? LIMIT 10')
    .bind('published')
    .all();
  
  // 5分間キャッシュ
  await EMDASH_KV.put(cacheKey, JSON.stringify(posts), {
    expirationTtl: 300,
  });
  
  return Response.json(posts, {
    headers: { 'X-Cache': 'MISS' },
  });
};
```

---

## 4.4 Cloudflare サービスのローカル開発

Wrangler は本番と同じ環境をローカルで再現します。

```bash
# ローカル D1 のデータを確認
wrangler d1 execute my-emdash-db --local \
  --command "SELECT * FROM posts LIMIT 5"

# ローカル KV の値を確認
wrangler kv key list --local --binding=EMDASH_KV

# ローカル R2 のオブジェクト一覧
wrangler r2 object list my-emdash-media --local
```

## 4.5 サービスの接続図

```
Browser
  │
  ▼
Cloudflare Workers (Astro SSR)
  │         │         │
  ▼         ▼         ▼
D1 DB    R2 Storage  KV Store
(記事・   (画像・     (設定・
 ユーザー  メディア)   キャッシュ)
 データ)
```

---

[← 第3章に戻る](./03-emdash-setup.md) | [次の章へ → 第5章: Dynamic Workers プラグイン開発](./05-plugin-system.md)
