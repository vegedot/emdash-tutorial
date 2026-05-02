# Cloudflare EmDash + Astro チュートリアル

Cloudflare が開発した次世代 CMS「EmDash」と Astro フレームワークを学ぶためのハンズオンチュートリアルです。

## EmDash とは？

EmDash は Cloudflare が 2026 年 4 月に発表した、WordPress の「精神的後継者」を目指すオープンソース CMS です。

| 特徴 | 説明 |
|------|------|
| **フルスタック TypeScript** | フロントエンドからバックエンドまで型安全 |
| **Astro ベース** | Astro 6.0 をコアフレームワークに採用 |
| **Cloudflare Workers 上で動作** | エッジコンピューティングでグローバル高速配信 |
| **Dynamic Workers プラグイン** | 各プラグインを分離サンドボックスで実行（セキュア） |
| **MIT ライセンス** | 完全オープンソース |

## チュートリアル構成

```
docs/
├── 01-introduction.md        # EmDash と Astro の概要
├── 02-astro-basics.md        # Astro フレームワーク入門
├── 03-emdash-setup.md        # EmDash のセットアップ
├── 04-cloudflare-services.md # Cloudflare D1・R2・KV の活用
├── 05-plugin-system.md       # Dynamic Workers プラグイン開発
└── 06-deployment.md          # Cloudflare Workers へのデプロイ

examples/
└── my-emdash-site/           # 完成したサンプルアプリケーション
    ├── astro.config.mjs
    ├── wrangler.jsonc
    ├── src/
    │   ├── pages/
    │   ├── layouts/
    │   └── components/
    └── plugins/
        └── my-first-plugin/
```

## 前提知識

- JavaScript / TypeScript の基礎
- HTML / CSS の基礎
- コマンドライン操作の基礎

## 必要な環境

- Node.js 20 以上
- pnpm 9 以上（または npm / yarn）
- Cloudflare アカウント（無料プラン可）
- Git

## クイックスタート

```bash
# Node.js のバージョン確認
node -v  # v20.0.0 以上

# pnpm のインストール（未インストールの場合）
npm install -g pnpm

# Cloudflare CLI (Wrangler) のインストール
npm install -g wrangler

# Cloudflare にログイン
wrangler login

# チュートリアルのサンプルを試す
cd examples/my-emdash-site
pnpm install
pnpm dev
```

## 参考リンク

- [EmDash 公式 GitHub](https://github.com/emdash-cms/emdash)
- [Cloudflare ブログ: EmDash 発表記事](https://blog.cloudflare.com/emdash-wordpress/)
- [Astro 公式ドキュメント](https://docs.astro.build/)
- [Cloudflare Workers ドキュメント](https://developers.cloudflare.com/workers/)
- [Astro + Cloudflare Workers ガイド](https://developers.cloudflare.com/workers/framework-guides/web-apps/astro/)
