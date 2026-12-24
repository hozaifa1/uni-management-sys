import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Stands in for the /api rewrite in vercel.json when previewing a live build.
  preview: { proxy: { '/api': 'http://localhost:8000' } },
})
