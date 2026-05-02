/// <reference path="../.astro/types.d.ts" />
/// <reference types="astro/client" />

type Runtime = import("@astrojs/cloudflare").Runtime<Env>;

declare namespace App {
  interface Locals extends Runtime {}
}

interface Env {
  DB: D1Database;
  MEDIA: R2Bucket;
  EMDASH_KV: KVNamespace;
  SITE_URL: string;
  JWT_SECRET: string;
}
