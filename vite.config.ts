import { defineConfig, loadEnv } from 'vite';
import { validateHostedBuild } from './src/deployment-config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
export default defineConfig(({ command, mode }) => {
  validateHostedBuild(command, { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env });
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        includeAssets: ['icon.svg', 'icon-192.png', 'icon-512.png'],
        manifest: {
          name: 'KotaLabs Tailor Management',
          short_name: 'KotaLabs',
          theme_color: '#285f4e',
          background_color: '#f7f7f0',
          display: 'standalone',
          start_url: '/',
          icons: [
            { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
          globIgnores: ['ocr/**'],
        },
      }),
    ],
    server: { host: '0.0.0.0', allowedHosts: true },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            backup: ['jszip', 'zod'],
            react: ['react', 'react-dom/client'],
          },
        },
      },
    },
  };
});
