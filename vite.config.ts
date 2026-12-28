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
import { loadEnv } from "vite";
import {
  replaceGeneratedSupabaseConfig,
  validateSupabaseTarget,
} from "./scripts/supabase-target";

let resolvedCommand: "serve" | "build" = "serve";
let resolvedEnv: Record<string, string | undefined> = {};

export default defineConfig({
  vite: {
    plugins: [
      {
        name: "legalos-supabase-target",
        enforce: "pre",
        config(_config, env) {
          resolvedCommand = env.command;
          resolvedEnv = {
            ...loadEnv(env.mode, process.cwd(), ""),
            ...process.env,
          };
        },
        transform(code, id) {
          const sourceId = (id.split("?")[0] ?? id).replaceAll(String.fromCharCode(92), "/");
          if (!sourceId.endsWith("/src/integrations/supabase/client.ts")) return;

          const localDev =
            resolvedCommand === "serve" && resolvedEnv["LEGALOS_LOCAL_DEV"] === "1";
          const hasPreviewTarget = Boolean(
            resolvedEnv["VITE_SUPABASE_URL"] ||
              resolvedEnv["VITE_SUPABASE_PUBLISHABLE_KEY"],
          );

          // An unconfigured dev server remains on the generated synthetic target.
          // Every build, and every explicitly configured preview, must provide a target.
          if (resolvedCommand === "serve" && !localDev && !hasPreviewTarget) return;

          const url = localDev
            ? resolvedEnv["SUPABASE_URL"]
            : resolvedEnv["VITE_SUPABASE_URL"];
          const key = localDev
            ? resolvedEnv["SUPABASE_PUBLISHABLE_KEY"]
            : resolvedEnv["VITE_SUPABASE_PUBLISHABLE_KEY"];

          if (!url || !key) {
            throw new Error(
              "Configure VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY for builds/previews, or loopback SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY with LEGALOS_LOCAL_DEV=1.",
            );
          }

          validateSupabaseTarget({ url, key, local: localDev });
          return replaceGeneratedSupabaseConfig(code, url, key);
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
