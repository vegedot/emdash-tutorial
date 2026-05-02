import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import emdash from 'emdash';

export default defineConfig({
  output: 'server',
  adapter: cloudflare(),

  integrations: [
    emdash({
      siteName: 'My EmDash Site',
      adminPath: '/_emdash/admin',

      plugins: [
        './plugins/page-view-counter',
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
