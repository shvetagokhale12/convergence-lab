import { defineConfig } from 'vite';
// relative base so the built folder works from any path (Vercel root, subfolder, or a hosted preview)
export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 700 } });
