import { varlockVitePlugin } from "@varlock/vite-integration";

export default defineNuxtConfig({
    compatibilityDate: "2024-11-01",
    routeRules: {
        "/api/ping": {
            cors: true,
            headers: {
                "Cache-Control": "no-store",
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Methods": "GET",
                "Access-Control-Allow-Headers":
                    "Origin, Content-Type, Accept, Authorization, X-Requested-With",
                "Access-Control-Allow-Credentials": "true",
            },
        },
    },
    extends: [
        ["github:DCC-BS/nuxt-layers/logger", { install: true }],
        ["github:DCC-BS/nuxt-layers/auth", { install: true }],
        ["github:DCC-BS/nuxt-layers/backend_communication", { install: true }],
        ["github:DCC-BS/nuxt-layers/health_check", { install: false }],
        ["github:DCC-BS/nuxt-layers/dcc-app-config"],
        ["github:DCC-BS/nuxt-layers/app-integration", { install: true }],
        process.env.USE_FEEDBACK === "true"
            ? ["github:DCC-BS/nuxt-layers/feedback-control", { install: true }]
            : undefined,
    ],
    fonts: {
        providers: {
            bunny: false,
        },
    },
    build: {
        analyze: false,
    },
    vite: {
        server: {
            allowedHosts: [],
        },
        optimizeDeps: {
            include: [
                "pino", // CJS
                "@dcc-bs/communication.bs.js",
                "uuid",
                "zod",
                "@vueuse/core",
                "@mohtasham/md-to-docx",
                "dexie",
            ],
        },
        plugins: [varlockVitePlugin({ ssrInjectMode: "resolved-env" })],
        build: {
            chunkSizeWarningLimit: 1000,
        },
        resolve: {
            alias: {
                dexie: "dexie/dist/dexie.mjs",
            },
        },
    },
    app: {
        head: {
            titleTemplate: "BS Übersetzer",
            link: [
                { rel: "icon", type: "image/x-icon", href: "/favicon.ico" },
                {
                    rel: "icon",
                    type: "image/svg+xml",
                    href: "/favicon.svg",
                },
                {
                    rel: "icon",
                    type: "image/png",
                    sizes: "32x32",
                    href: "/favicon-32x32.png",
                },
                {
                    rel: "icon",
                    type: "image/png",
                    sizes: "16x16",
                    href: "/favicon-16x16.png",
                },
                {
                    rel: "apple-touch-icon",
                    sizes: "180x180",
                    href: "/apple-touch-icon.png",
                },
            ],
            htmlAttrs: {
                lang: "de",
            },
            meta: [
                { charset: "utf-8" },
                {
                    name: "viewport",
                    content: "width=device-width, initial-scale=1",
                },
                {
                    name: "apple-mobile-web-app-title",
                    content: "BS Übersetzer",
                },
                { name: "application-name", content: "BS Übersetzer" },
                { name: "mobile-web-app-capable", content: "yes" },
                {
                    name: "apple-mobile-web-app-status-bar-style",
                    content: "black-translucent",
                },
            ],
        },
    },
    ui: {
        colorMode: false,
    },
    modules: [
        "@nuxt/ui",
        "@nuxtjs/i18n",
        "@dcc-bs/common-ui.bs.js",
        "@dcc-bs/dependency-injection.bs.js",
        "@dcc-bs/audio-recorder.bs.js",

        "@nuxtjs/mdc",

        "@vite-pwa/nuxt",
        "motion-v/nuxt",
    ],
    devtools: { enabled: false },
    css: ["~/assets/css/main.css"],
    typescript: {
        typeCheck: true,
        strict: true,
    },
    i18n: {
        locales: [
            {
                code: "en",
                name: "English",
                file: "en.json",
            },
            {
                code: "de",
                name: "Deutsch",
                file: "de.json",
            },
        ],
        defaultLocale: "de",
        strategy: "no_prefix",
        detectBrowserLanguage: {
            useCookie: true,
            cookieKey: "i18n_redirected",
            redirectOn: "no prefix",
            alwaysRedirect: false,
        },
    },
    runtimeConfig: {
        // The MCP endpoint for AI assistants reads NUXT_INTEGRATION_* (layer app-integration,
        // docs/ai-assistant-integration.md). Off unless NUXT_INTEGRATION_ENABLED=true.
        integration: { enabled: false },
        feedback: {
            repo: "Feedback",
            repoOwner: "DCC-BS",
            project: "BS-Uebersetzer",
            githubToken: process.env.NUXT_FEEDBACK_GITHUB_TOKEN,
        },
        public: {
            useFeedback: process.env.USE_FEEDBACK === "true",
            useDummyData: process.env.DUMMY,
            logger: {
                // Override at runtime with NUXT_PUBLIC_LOGGER_LOGLEVEL
                loglevel:
                    process.env.LOG_LEVEL ||
                    (process.env.NODE_ENV === "production" ? "info" : "debug"),
            },
        },
    },
    pwa: {
        devOptions: {
            enabled: false,
        },
        registerType: "autoUpdate",
        // @dcc-bs/common-ui.bs.js >= 2.2 bundles pdf.js (~2.5 MB lazy chunk),
        // which is over workbox's 2 MiB default and fails the build.
        // @vite-pwa/nuxt 2 takes this option at the top level, not in `workbox`.
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        workbox: {
            globPatterns: ["**/*.{js,css,html,png,jpg,jpeg,svg,ico}"],
            globIgnores: ["dev-sw-dist/**/*"],
            // SSR app: "/" is not precached, so a navigation fallback would make
            // workbox throw and skip registering the routes below
            navigateFallback: null,
            clientsClaim: true,
            skipWaiting: true,
            // @vite-pwa/nuxt 1 enabled this by default; 2 no longer does.
            cleanupOutdatedCaches: true,
            runtimeCaching: [
                {
                    urlPattern: /\/favicon\.ico$/,
                    handler: "CacheFirst",
                    options: {
                        cacheName: "favicon-cache",
                        expiration: {
                            maxEntries: 1,
                            maxAgeSeconds: 7 * 24 * 60 * 60,
                        },
                    },
                },
            ],
        },
        client: {
            periodicSyncForUpdates: 60 * 10,
        },

        manifest: {
            name: "BS Übersetzer",
            short_name: "Übersetzer",
            description:
                "Übersetzer für den Kanton Basel-Stadt. Entwickelt vom DCC - Data Competence Center",
            theme_color: "#8c4a92",
            background_color: "#FFFFFF",
            display: "standalone",
            orientation: "portrait",
            icons: [
                {
                    src: "/android-chrome-192x192.png",
                    sizes: "192x192",
                    type: "image/png",
                    purpose: "any",
                },
                {
                    src: "/android-chrome-512x512.png",
                    sizes: "512x512",
                    type: "image/png",
                    purpose: "any",
                },
                {
                    src: "/android-chrome-512x512.png",
                    sizes: "512x512",
                    type: "image/png",
                    purpose: "maskable",
                },
            ],
        },
    },
});
