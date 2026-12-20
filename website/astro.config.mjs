import sitemap from "@astrojs/sitemap";
import { defineConfig } from "astro/config";

export default defineConfig({
  output: "static",
  trailingSlash: "always",
  site: "https://engebreth.com",
  integrations: [
    sitemap({
      // Keep the noindex resume out of the sitemap.
      filter: (page) => !page.includes("/resume"),
    }),
  ],
  build: {
    // Emit scripts as external files (never inlined) so a strict
    // Content-Security-Policy (script-src 'self') can allow them.
    inlineStylesheets: "never",
  },
  vite: {
    build: {
      assetsInlineLimit: 0,
    },
  },
});
