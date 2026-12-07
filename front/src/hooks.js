import { useCallback, useEffect, useState } from "react";

/** Charge une donnée depuis l'API, avec rechargement et gestion d'erreur. */
export function useApi(fetcher, deps = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(fetcher, deps);

  const reload = useCallback(async () => {
    try {
      setError(null);
      setData(await load());
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [load]);

  useEffect(() => {
    reload();
  }, [reload]);

  /** Exécute une action (POST/PATCH...) puis recharge. */
  const run = useCallback(
    async (action) => {
      try {
        setError(null);
        await action();
        await reload();
        return true;
      } catch (e) {
        setError(e.message);
        return false;
      }
    },
    [reload]
  );

  return { data, error, loading, reload, run, setError };
}

/** Onglet courant stocké dans l'URL (#sport, #business...). */
export function useHashTab(defaultTab) {
  const read = () => window.location.hash.slice(1) || defaultTab;
  const [tab, setTab] = useState(read);
  useEffect(() => {
    const onChange = () => setTab(read());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  });
  return tab;
}
