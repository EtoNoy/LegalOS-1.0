// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  vite: {
    plugins: [
      {
        name: "legalos-isolated-supabase",
        apply: "serve",
        enforce: "pre",
        transform(code, id) {
          if (
            !id.endsWith("/src/integrations/supabase/client.ts") ||
            process.env["LEGALOS_LOCAL_DEV"] !== "1"
          )
            return;
          if (
            !code.includes('export const SUPABASE_URL = "') ||
            !code.includes('export const SUPABASE_PUBLISHABLE_KEY = "')
          )
            throw Error("Generated Supabase configuration changed. Refusing hosted fallback.");
          const url = process.env["SUPABASE_URL"] ?? "";
          const key = process.env["SUPABASE_PUBLISHABLE_KEY"] ?? "";
          if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(url) || !key || key.startsWith("sb_secret_"))
            throw Error("Specify the local Supabase URL and anon key");
          if (
            !key.startsWith("sb_publishable_") &&
            JSON.parse(Buffer.from(key.split(".")[1] ?? "", "base64url").toString()).role !== "anon"
          )
            throw Error("Only publishable keys are allowed");
          return code
            .replace(
              /export const SUPABASE_URL = "[^"]+";/,
              "export const SUPABASE_URL = " + JSON.stringify(url) + ";",
            )
            .replace(
              /export const SUPABASE_PUBLISHABLE_KEY = "[^"]+";/,
              "export const SUPABASE_PUBLISHABLE_KEY = " + JSON.stringify(key) + ";",
            );
        },
      },
    ],
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
