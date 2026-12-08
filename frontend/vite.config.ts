import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsConfigPaths from "vite-tsconfig-paths";
import { nitro } from "nitro/vite";

export default defineConfig({
  plugins: [
    tsConfigPaths(),
    tanstackStart({ server: { entry: "./server.ts" } }),
    nitro(),
    viteReact(),
    tailwindcss(),
  ],
  server: { host: "127.0.0.1", port: 3000 },
});
