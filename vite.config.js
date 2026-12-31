import { defineConfig, loadEnv } from 'vite';
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname); for (const k of ['VITE_EMAIL', 'VITE_VIDEO_URL']) if (!env[k]) console.warn(`${k} is not set: the landing page hides what needs it. See .env.example.`);
  return { base: './', server: { port: 5199, strictPort: true, hmr: false }, build: { rolldownOptions: { input: ['index.html', 'play.html'] }, target: 'esnext', chunkSizeWarningLimit: 3000 } };
});
