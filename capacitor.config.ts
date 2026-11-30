import type { CapacitorConfig } from '@capacitor/cli';
const config: CapacitorConfig = {
  appId: 'in.kotalabs.tailor',
  appName: 'KotaLabs',
  webDir: 'dist',
  server: { androidScheme: 'https' },
  android: { allowMixedContent: false },
  plugins: { SystemBars: { insetsHandling: 'disable' } },
};
export default config;
