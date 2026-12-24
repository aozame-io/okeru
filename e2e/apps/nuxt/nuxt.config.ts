export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  telemetry: false,
  modules: [['okeru/nuxt', { offline: process.env.OFFLINE, visited: ['/'] }]],
  app: { head: { link: [{ rel: 'manifest', href: '/manifest.webmanifest' }] } },
});
