import { defineConfig, loadEnv } from 'vite';
// The policy from docs/SECURITY.md, written into the built pages for hosts that cannot send headers (GitHub Pages). Keep the two the same.
const CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self'; connect-src 'self' blob: data:; frame-src https://www.youtube-nocookie.com; object-src 'none'; base-uri 'none'; form-action 'none'";
const policy = { name: 'policy', apply: 'build', transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }, { tag: 'meta', attrs: { name: 'referrer', content: 'no-referrer' }, injectTo: 'head-prepend' }] };
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname); for (const k of ['VITE_EMAIL', 'VITE_VIDEO_URL']) if (!env[k]) console.warn(`${k} is not set: the landing page hides what needs it. See .env.example.`);
  return { base: './', plugins: [policy], server: { port: 5199, strictPort: true, hmr: false }, build: { rolldownOptions: { input: ['index.html', 'play.html'] }, target: 'esnext', chunkSizeWarningLimit: 3000 } };
});
