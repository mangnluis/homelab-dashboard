/**
 * Moteur de la carte de l'accueil (chargé à part : maplibre-gl ne part que si
 * l'accueil s'affiche). Carte inclinée, bâtiments 3D, rotation très lente.
 *
 * Économie : ~24 images/s au plus, pause quand l'onglet est caché, quand la
 * carte sort de l'écran ou pendant le défilement de la page ; rotation figée
 * avec prefers-reduced-motion. Si l'appareil peine, on baisse d'abord la
 * résolution, puis on fige la rotation.
 */
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { buildStyle, readThemeColors } from "./style.js";

const FPS = 24;
const DEG_PER_S = 0.75;         // un tour en 8 minutes
const SLOW_MS = 1000 / 16;      // en dessous de ~16 images/s, l'appareil peine
const SCROLL_IDLE_MS = 220;

export function createCityMap(container, { lat, lon }) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const dark = matchMedia("(prefers-color-scheme: dark)");
  let pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);

  const map = new maplibregl.Map({
    container,
    style: buildStyle(readThemeColors()),
    center: [lon, lat],
    zoom: 14.8,
    pitch: 55,
    bearing: -20,
    interactive: false,
    attributionControl: false,
    fadeDuration: 0,
    renderWorldCopies: false,
    pixelRatio,
    maxTileCacheSize: 60,
    canvasContextAttributes: { antialias: false, powerPreference: "low-power" },
  });
  map.on("error", () => {}); // hors ligne : tuiles manquantes, on garde le fond

  // ---- rotation
  let raf = 0, last = 0, visible = true, scrolling = false, frozen = false, scrollTimer = 0;
  let slowFrames = 0, ticks = 0;
  const running = () => !frozen && !reduced.matches && visible && !scrolling && !document.hidden;

  const tick = (now) => {
    raf = 0;
    if (!running()) return;
    raf = requestAnimationFrame(tick);
    const dt = now - last;
    if (dt < 1000 / FPS - 2) return;
    last = now;
    if (dt > 300) return; // reprise après une pause : pas de saut
    // Surveille la cadence : si elle s'effondre, on allège puis on fige
    ticks++;
    if (dt > SLOW_MS) slowFrames++;
    if (ticks >= 48) {
      if (slowFrames > 24) degrade();
      ticks = 0; slowFrames = 0;
    }
    map.setBearing((map.getBearing() + (DEG_PER_S * dt) / 1000) % 360);
  };
  const degrade = () => {
    if (pixelRatio > 1) { pixelRatio = 1; map.setPixelRatio(1); }
    else { frozen = true; }
  };
  const kick = () => { if (!raf && running()) { last = performance.now(); raf = requestAnimationFrame(tick); } };

  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; kick(); });
  io.observe(container);

  const onScroll = () => {
    scrolling = true;
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => { scrolling = false; kick(); }, SCROLL_IDLE_MS);
  };
  const onVisibility = () => kick();
  const onTheme = () => map.setStyle(buildStyle(readThemeColors()));
  // accent du jour : theme.js change <html data-day> après minuit
  const mo = new MutationObserver(onTheme);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-day"] });

  window.addEventListener("scroll", onScroll, { passive: true, capture: true });
  document.addEventListener("visibilitychange", onVisibility);
  reduced.addEventListener("change", kick);
  dark.addEventListener("change", onTheme);
  map.once("load", kick);

  return {
    setCenter(lat2, lon2) { map.jumpTo({ center: [lon2, lat2] }); },
    destroy() {
      cancelAnimationFrame(raf);
      clearTimeout(scrollTimer);
      io.disconnect();
      mo.disconnect();
      window.removeEventListener("scroll", onScroll, { capture: true });
      document.removeEventListener("visibilitychange", onVisibility);
      reduced.removeEventListener("change", kick);
      dark.removeEventListener("change", onTheme);
      map.remove();
    },
  };
}
