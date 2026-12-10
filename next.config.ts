import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { withSentryConfig } from "@sentry/nextjs/config";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

// Profile photos live in this project's Supabase Storage (public buckets).
// Next's image optimizer only loads hosts allow-listed here -- without
// this, <Image src={photoUrl}> fails for every uploaded photo. Only our
// own project: allowing every *.supabase.co would let anyone have our
// server fetch and process images from a Supabase project of their own.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL) : null;

const nextConfig: NextConfig = {
  experimental: {
    // Remember a visited page for 30 seconds, so going back and forth
    // between tabs (Home, Messages, Home) shows it at once instead of
    // waiting on the server again. Anything that changes data calls
    // router.refresh(), which clears this memory.
    staleTimes: { dynamic: 30 },
  },
  compiler: {
    // Sentry only reports errors here (tracesSampleRate is 0 everywhere),
    // so leave its performance-tracing and debug-logging code out of the
    // download. Sentry's own option for this works only with webpack.
    define: { __SENTRY_TRACING__: false, __SENTRY_DEBUG__: false },
  },
  images: {
    // Photo addresses are unique per upload (a new photo is a new file), so
    // a resized copy never goes stale: keep it a month in browsers and in
    // the resizer's cache instead of going back to Supabase's metered CDN.
    minimumCacheTTL: 60 * 60 * 24 * 31,
    formats: ["image/avif", "image/webp"],
    remotePatterns: supabaseUrl
      ? [
          {
            protocol: supabaseUrl.protocol === "http:" ? "http" : "https",
            hostname: supabaseUrl.hostname,
            port: supabaseUrl.port,
            pathname: "/storage/v1/object/public/**",
          },
        ]
      : [],
  },
};

const config = withNextIntl(nextConfig);

// Readable stack traces in Sentry need the build's source maps uploaded,
// which needs a Sentry auth token -- without one, the build is unchanged.
export default process.env.SENTRY_AUTH_TOKEN
  ? withSentryConfig(config, {
      org: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
      authToken: process.env.SENTRY_AUTH_TOKEN,
      silent: true,
      // Upload the maps, then keep them off the public site.
      sourcemaps: { deleteSourcemapsAfterUpload: true },
    })
  : config;
