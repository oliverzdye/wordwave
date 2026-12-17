import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { handlePolly } from "./server/polly";
import { handleFeedArt } from "./server/feed-art";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "POLLY_");
  const pollyApi = {
    name: "polly-api",
    configureServer(server: import("vite").ViteDevServer) {
      server.middlewares.use(
        "/api/feed-art",
        (req, res) => void handleFeedArt(req, res, env),
      );
      server.middlewares.use(
        "/api/explore",
        (req, res) => void handlePolly(req, res, env, "photo"),
      );
      server.middlewares.use(
        "/api/word-example",
        (req, res) => void handlePolly(req, res, env, "detail"),
      );
    },
    configurePreviewServer(server: import("vite").PreviewServer) {
      server.middlewares.use(
        "/api/feed-art",
        (req, res) => void handleFeedArt(req, res, env),
      );
      server.middlewares.use(
        "/api/explore",
        (req, res) => void handlePolly(req, res, env, "photo"),
      );
      server.middlewares.use(
        "/api/word-example",
        (req, res) => void handlePolly(req, res, env, "detail"),
      );
    },
  };
  return {
    // 发布平台通过反向代理访问 preview 服务，必须允许代理域名，
    // 否则 Vite 会以 “Blocked request. This host is not allowed” 返回 403。
    server: { allowedHosts: true },
    preview: { allowedHosts: true },
    plugins: [
      react(),
      pollyApi,
      VitePWA({
        registerType: "autoUpdate",
        injectRegister: false,
        includeAssets: [
          "icons/*.png",
          "feed/ambient/*.webp",
          "feed/ambient/thumb/*.webp",
          "feed/atlas/*.webp",
          "feed/comic/*.jpg",
          "explore/breakfast.jpg",
        ],
        manifest: {
          id: "/wordtide",
          name: "WordWave",
          short_name: "WordWave",
          description: "上滑学单词，拍照学身边的英文。",
          lang: "zh-CN",
          start_url: "/",
          scope: "/",
          display: "standalone",
          background_color: "#101010",
          theme_color: "#101010",
          icons: [
            {
              src: "/icons/icon-192.png",
              sizes: "192x192",
              type: "image/png",
              purpose: "any",
            },
            {
              src: "/icons/icon-512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "any",
            },
            {
              src: "/icons/maskable-512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "maskable",
            },
          ],
        },
        workbox: {
          globPatterns: [
            "**/*.{js,css,html}",
            "icons/*.png",
            "lexicons/catalog.json",
          ],
          cleanupOutdatedCaches: true,
          skipWaiting: true,
          clientsClaim: true,
          navigateFallback: "/index.html",
          navigateFallbackDenylist: [/^\/lexicons\//, /^\/audio\//, /^\/api\//],
        },
      }),
    ],
  };
});
