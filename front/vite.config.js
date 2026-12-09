import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// En dev, /api est redirigé vers l'API lancée avec docker-compose.dev.yml
export default defineConfig({
  plugins: [react()],
  // maplibre-gl (~1 Mo, 290 Ko compressé) est dans son propre chunk, chargé par l'accueil seulement
  build: { chunkSizeWarningLimit: 1100 },
  server: {
    proxy: {
      "/api": {
        target: "http://localhost:8000",
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
});
