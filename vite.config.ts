import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/,
              priority: 30,
            },
            {
              name: 'vendor-motion',
              test: /node_modules[\\/](framer-motion|motion-dom|motion-utils)[\\/]/,
              priority: 25,
            },
            {
              name: 'vendor-dexie',
              test: /node_modules[\\/](dexie|dexie-react-hooks)[\\/]/,
              priority: 20,
            },
            {
              name: 'vendor-supabase',
              test: /node_modules[\\/]@supabase[\\/]/,
              priority: 20,
            },
            {
              name: 'vendor-lucide',
              test: /node_modules[\\/]lucide-react[\\/]/,
              priority: 15,
            },
            {
              name: 'vendor-i18n',
              test: /node_modules[\\/](i18next|react-i18next)[\\/]/,
              priority: 15,
            },
            {
              name: 'vendor-fsrs',
              test: /node_modules[\\/]ts-fsrs[\\/]/,
              priority: 15,
            },
            {
              name: 'curriculum-core',
              test: /src[\\/]data[\\/]curriculum[\\/](section-a0-alphabet|section-a1-starter|visualGrammarCards|curriculumRegistry)/,
              priority: 12,
              includeDependenciesRecursively: false,
            },
            {
              name: 'curriculum-a1-expansion',
              test: /src[\\/]data[\\/]curriculum[\\/]section-a1-expansion\.json/,
              priority: 14,
            },
            {
              name: 'curriculum-a2-core',
              test: /src[\\/]data[\\/]curriculum[\\/]section-a2-core\.json/,
              priority: 14,
            },
            {
              name: 'curriculum-drills-audio',
              test: /src[\\/]data[\\/]curriculum[\\/](v2-drills|word-audio-map)\.json/,
              priority: 12,
            },
            {
              name: 'i18n-locales',
              test: /src[\\/]i18n[\\/]/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
})
