import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: '/chater/',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['icons/chater.svg'],
      manifest: {
        id: './',
        name: 'Chater',
        short_name: 'Chater',
        description: 'Connect. Converse. Share.',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0B1014',
        theme_color: '#0B1014',
        icons: [
          { src: 'icons/chater.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }
        ]
      },
      workbox: {
        // Online launches request the current HTML. The matching, precached
        // app shell is still available when the network is offline or slow.
        navigateFallback: null,
        skipWaiting: true,
        clientsClaim: true,
        directoryIndex: null,
        runtimeCaching: [{
          urlPattern: ({request,url,sameOrigin})=>request.mode==='navigate'&&sameOrigin&&url.pathname.startsWith('/chater/'),
          handler:'NetworkOnly',
          options:{fetchOptions:{cache:'reload'},precacheFallback:{fallbackURL:'/chater/index.html'}}
        }],
        importScripts: ['call-push.js'],
        globPatterns: ['**/*.{js,css,html,svg,woff2}']
      }
    })
  ]
})
