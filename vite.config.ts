import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  const rootDir = import.meta.dirname || process.cwd();
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: null,
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'VZ Desk — Ruang Kerja Kolaboratif 17 Aplikasi',
          short_name: 'VZ Desk',
          description:
            'Ruang kerja kolaboratif 17 aplikasi dalam ekosistem vz.gay dengan dukungan OpenDocument/Office, publikasi view.vz.gay, dan enkripsi Brankas .anf.',
          theme_color: '#0B0D11',
          background_color: '#0B0D11',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          file_handlers: [
            {
              action: '/',
              accept: {
                'application/vnd.vzdesk.doc+zip': ['.vzdoc'],
                'application/vnd.vzdesk.sheet+zip': ['.vzsheet'],
                'application/vnd.vzdesk.slide+zip': ['.vzslide'],
                'application/vnd.vzdesk.form+zip': ['.vzform'],
                'application/vnd.vzdesk.diary+zip': ['.vzdiary'],
                'application/vnd.vzdesk.press+zip': ['.vzpress'],
                'application/vnd.vzdesk.flow+zip': ['.vzflow'],
                'application/vnd.vzdesk.draw+zip': ['.vzdraw'],
                'application/vnd.vzdesk.craft+zip': ['.vzcraft'],
                'application/vnd.vzdesk.design+zip': ['.vzdesign'],
                'application/vnd.vzdesk.motion+zip': ['.vzmotion'],
                'application/vnd.vzdesk.math+zip': ['.vzmath'],
                'application/vnd.vzdesk.ekon+zip': ['.vzekon'],
                'application/vnd.vzdesk.metric+zip': ['.vzmetric'],
                'application/vnd.vzdesk.chat+zip': ['.vzchat'],
                'application/vnd.vzdesk.group+zip': ['.vzgroup'],
                'application/vnd.vzdesk.contact+zip': ['.vzcontact'],
                'application/vnd.vzdesk.cite+zip': ['.vzcite'],
                'application/vnd.vzdesk.shortcut+json': ['.vzdesk'],
              },
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          navigateFallbackDenylist: [/^\/auth\//, /^\/api\//, /^\/internal\//, /^\/ws\//],
          maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
