import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Relative paths, so the built site works at a domain's root or in any folder.
export default defineConfig({ base: './', plugins: [react()], build: { target: 'es2022' } });
