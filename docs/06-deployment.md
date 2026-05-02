# 第6章: Cloudflare Workers へのデプロイ

## 6.1 デプロイ前の準備

### Cloudflare アカウントの設定

```bash
# Wrangler で Cloudflare にログイン
wrangler login

# ログインを確認
wrangler whoami
# → Logged in as your@email.com (Account: Your Account Name)
```

### 本番環境のリソース作成

ローカル開発では自動作成されますが、本番用は手動で作成します。

```bash
# 1. D1 データベースの作成
wrangler d1 create my-emdash-db

# 出力から database_id をコピーして wrangler.jsonc に設定
# "database_id": "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"

# 2. R2 バケットの作成
wrangler r2 bucket create my-emdash-media

# 3. KV ネームスペースの作成
wrangler kv namespace create EMDASH_KV

# 出力から id をコピーして wrangler.jsonc の id に設定
```

### wrangler.jsonc の最終確認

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
      "database_id": "実際のID"  // ← wrangler d1 create の出力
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
      "id": "実際のID"  // ← wrangler kv namespace create の出力
    }
  ],
  
  // 環境変数（シークレット）
  "vars": {
    "SITE_URL": "https://your-site.workers.dev"
  }
}
```

### シークレットの設定

パスワードや API キーはコードに書かず、Wrangler のシークレット機能を使います。

```bash
# JWT シークレットを設定（管理画面の認証に使用）
wrangler secret put JWT_SECRET
# → Enter a secret value: （入力は非表示）

# メール送信用（オプション）
wrangler secret put SMTP_PASSWORD
```

## 6.2 ビルドとプレビュー

### 本番ビルド

```bash
pnpm build

# 出力:
# ✓ Built in 4.2s
# dist/
# ├── _worker.js    ← Workers のエントリーポイント
# ├── _headers      ← HTTP ヘッダー設定
# └── assets/       ← 静的ファイル
```

### 本番ビルドのローカルプレビュー

デプロイ前に本番と同じ環境でテストできます：

```bash
pnpm preview

# → workerd が起動
# → http://localhost:8787/ でアクセス可能
# ← 本番とほぼ同じ動作（D1・R2・KV もローカルの値を使用）
```

## 6.3 Cloudflare Workers へのデプロイ

```bash
# デプロイ実行
pnpm deploy
# または
wrangler deploy

# 出力例:
# ⛅️ wrangler 4.x.x
# ------------------
# Total Upload: 892.45 KiB / gzip: 231.12 KiB
# Worker Startup Time: 47 ms
# Uploaded my-emdash-site (3.52 sec)
# Deployed my-emdash-site triggers (0.45 sec)
#   https://my-emdash-site.your-subdomain.workers.dev
```

### 初回デプロイ後の作業

1. **管理者アカウントの作成**

   ```bash
   # 本番 DB でセットアップコマンドを実行
   wrangler d1 execute my-emdash-db \
     --command "INSERT INTO setup_required VALUES (1)"
   ```
   
   `https://your-site.workers.dev/_emdash/admin/setup` にアクセスして管理者を作成。

2. **マイグレーションの確認**

   ```bash
   # 本番 DB にマイグレーションが適用されているか確認
   wrangler d1 execute my-emdash-db \
     --command "SELECT * FROM emdash_migrations"
   ```

## 6.4 カスタムドメインの設定

### Cloudflare ダッシュボードから設定

1. Cloudflare ダッシュボード → Workers & Pages → `my-emdash-site`
2. 「Custom Domains」タブ → 「Add Custom Domain」
3. ドメインを入力: `blog.example.com`
4. Cloudflare が自動的に DNS レコードを設定

### wrangler.jsonc からも設定可能

```jsonc
{
  "name": "my-emdash-site",
  "routes": [
    {
      "pattern": "blog.example.com/*",
      "zone_name": "example.com"
    }
  ]
}
```

## 6.5 CI/CD パイプラインの設定

### GitHub Actions

`.github/workflows/deploy.yml`:

```yaml
name: Deploy to Cloudflare Workers

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  deploy:
    runs-on: ubuntu-latest
    
    steps:
      - uses: actions/checkout@v4
      
      - uses: pnpm/action-setup@v4
        with:
          version: 9
      
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: 'pnpm'
      
      - name: Install dependencies
        run: pnpm install --frozen-lockfile
      
      - name: Run tests
        run: pnpm test
      
      - name: Build
        run: pnpm build
      
      # PR のときはプレビューデプロイ
      - name: Deploy Preview
        if: github.event_name == 'pull_request'
        run: pnpm wrangler deploy --env preview
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
      
      # main ブランチのときは本番デプロイ
      - name: Deploy Production
        if: github.ref == 'refs/heads/main'
        run: pnpm wrangler deploy
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
```

### GitHub Secrets の設定

1. GitHub リポジトリ → Settings → Secrets and variables → Actions
2. `CLOUDFLARE_API_TOKEN` を追加

   ```bash
   # Cloudflare API トークンの作成
   # Cloudflare ダッシュボード → My Profile → API Tokens
   # → Create Token → Edit Cloudflare Workers テンプレートを使用
   ```

### プレビュー環境の設定

`wrangler.jsonc` に環境設定を追加:

```jsonc
{
  "name": "my-emdash-site",
  
  "env": {
    "preview": {
      "name": "my-emdash-site-preview",
      "d1_databases": [
        {
          "binding": "DB",
          "database_name": "my-emdash-db-preview",
          "database_id": "プレビュー用のID"
        }
      ]
    }
  }
}
```

## 6.6 デプロイ後のモニタリング

### Cloudflare Analytics

```bash
# Workers のメトリクスを確認
wrangler tail  # リアルタイムログ

# 出力例:
# [2026-05-01 12:34:56] GET /blog/hello-world → 200 (42ms)
# [2026-05-01 12:34:57] GET /api/emdash/posts → 200 (8ms)
```

### Cloudflare ダッシュボードでの確認

- Workers & Pages → Analytics
  - リクエスト数
  - エラー率
  - CPU 使用時間
  - レスポンス時間の分布

### アラートの設定

```bash
# Workers のエラー率が 1% を超えたらアラート
# Cloudflare ダッシュボード → Notifications → Create Notification
# Type: Workers Usage Model → Error Rate
```

## 6.7 パフォーマンス最適化

### キャッシュの活用

```typescript
// Workers の Cache API を使った高度なキャッシュ
export const GET: APIRoute = async ({ request, locals }) => {
  const cache = caches.default;
  
  // キャッシュから取得を試みる
  const cachedResponse = await cache.match(request);
  if (cachedResponse) {
    return cachedResponse;
  }
  
  // DB から取得
  const posts = await locals.runtime.env.DB
    .prepare('SELECT * FROM posts WHERE status = ? LIMIT 10')
    .bind('published')
    .all();
  
  const response = Response.json(posts.results, {
    headers: {
      'Cache-Control': 'public, max-age=300',  // 5分キャッシュ
    },
  });
  
  // キャッシュに保存
  await cache.put(request, response.clone());
  
  return response;
};
```

### 画像の最適化

Cloudflare Images（有料オプション）または Cloudflare の自動画像最適化を活用:

```typescript
// R2 の画像を Cloudflare Images で変換
function getOptimizedImageUrl(key: string, width: number) {
  return `/cdn-cgi/image/width=${width},format=auto,quality=80/api/media/${key}`;
}
```

## 6.8 まとめ: デプロイチェックリスト

```
デプロイ前チェックリスト:

□ wrangler.jsonc の database_id が本番用 ID になっている
□ シークレット（JWT_SECRET など）が設定されている
□ pnpm build が成功する
□ pnpm preview でローカル動作確認済み
□ テストが全て通過している

デプロイ後チェックリスト:

□ 本番 URL でサイトにアクセスできる
□ /_emdash/admin で管理画面にアクセスできる
□ 管理者アカウントでログインできる
□ 投稿の作成・編集・削除ができる
□ メディアのアップロードができる
□ プラグインが正常に動作している
□ wrangler tail でエラーが出ていない
```

---

## おわりに

このチュートリアルを通じて、以下を学びました：

1. **Astro** の基本（コンポーネント、ルーティング、レイアウト）
2. **EmDash** の導入と管理画面の使い方
3. **Cloudflare D1**（SQL DB）、**R2**（ストレージ）、**KV** の活用
4. **Dynamic Workers** を使ったセキュアなプラグイン開発
5. **Cloudflare Workers** へのデプロイと CI/CD

次のステップとして、以下を試してみましょう：

- 独自のテーマを作成する
- より複雑なプラグインを開発する
- Cloudflare AI との連携（Workers AI）
- Cloudflare Queues を使った非同期処理

### 参考リンク

- [EmDash 公式 GitHub](https://github.com/emdash-cms/emdash)
- [Cloudflare ブログ: EmDash 発表](https://blog.cloudflare.com/emdash-wordpress/)
- [Astro ドキュメント](https://docs.astro.build/)
- [Cloudflare Workers ドキュメント](https://developers.cloudflare.com/workers/)
- [Cloudflare D1 ドキュメント](https://developers.cloudflare.com/d1/)
- [Cloudflare R2 ドキュメント](https://developers.cloudflare.com/r2/)
- [Cloudflare KV ドキュメント](https://developers.cloudflare.com/kv/)

[← 第5章に戻る](./05-plugin-system.md)
