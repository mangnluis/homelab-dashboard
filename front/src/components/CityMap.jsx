import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { PARIS, readPlace, roundCoord, samePlace, savePlace } from "../citymap/place.js";

/**
 * Carte décorative de la ville en tête de l'accueil. Le nom de la ville et le
 * dégradé s'affichent tout de suite (dernière ville connue) ; la carte MapLibre
 * arrive ensuite, chargée à part. Hors ligne ou sans WebGL : seulement le
 * dégradé et le nom, sans message d'erreur.
 */
export default function CityMap() {
  const [place, setPlace] = useState(() => readPlace() || PARIS);
  const [ready, setReady] = useState(false);
  const box = useRef(null);
  const engine = useRef(null);
  const placeRef = useRef(place);
  placeRef.current = place;

  // Position arrondie à ~1 km avant tout envoi ; refus -> Paris
  useEffect(() => {
    if (!navigator.geolocation) return;
    let alive = true;
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        const pos = { lat: roundCoord(coords.latitude), lon: roundCoord(coords.longitude) };
        const known = readPlace();
        if (samePlace(known, pos)) return;
        try {
          const { city, district } = await api.geoCity(pos.lat, pos.lon);
          const next = { ...pos, city, district: district || null };
          savePlace(next);
          if (alive) setPlace(next);
        } catch { /* hors ligne / Nominatim muet : on garde la dernière ville */ }
      },
      (err) => { if (alive && err.code === err.PERMISSION_DENIED) setPlace(PARIS); },
      { enableHighAccuracy: false, maximumAge: 30 * 60 * 1000, timeout: 15000 },
    );
    return () => { alive = false; };
  }, []);

  // Moteur chargé à la demande, et seulement en ligne
  useEffect(() => {
    let cancelled = false;
    const start = () => {
      if (engine.current || !navigator.onLine || !box.current) return;
      import("../citymap/engine.js")
        .then(({ createCityMap }) => {
          if (cancelled || engine.current || !box.current) return;
          engine.current = createCityMap(box.current, placeRef.current);
          setReady(true);
        })
        .catch(() => {}); // pas de WebGL, ou module indisponible hors ligne
    };
    start();
    window.addEventListener("online", start);
    return () => {
      cancelled = true;
      window.removeEventListener("online", start);
      engine.current?.destroy();
      engine.current = null;
    };
  }, []);

  useEffect(() => { engine.current?.setCenter(place.lat, place.lon); }, [place.lat, place.lon]);

  return (
    <section className={`citymap${ready ? " is-ready" : ""}`} aria-label={`Carte de ${place.city}`}>
      <div className="citymap-canvas" ref={box} aria-hidden="true" />
      <div className="citymap-fade" aria-hidden="true" />
      <div className="citymap-title">
        <h2>{place.city}</h2>
        {place.district && <p>{place.district}</p>}
      </div>
      <p className="citymap-credit">
        © <a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a>{" "}
        © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>
      </p>
    </section>
  );
}
