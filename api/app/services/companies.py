"""Recherche d'entreprises via l'API publique recherche-entreprises.api.gouv.fr
(gratuite, sans clé, ~7 requêtes/s max)."""

import httpx

API_URL = "https://recherche-entreprises.api.gouv.fr/search"
PER_PAGE = 25


class CompanySearchError(Exception):
    pass


def search_companies(*, naf: str, code_postal: str | None = None,
                     departement: str | None = None, q: str | None = None,
                     page: int = 1) -> dict:
    params = {
        "activite_principale": naf,
        "etat_administratif": "A",  # entreprises actives uniquement
        "per_page": PER_PAGE,
        "page": page,
    }
    if code_postal:
        params["code_postal"] = code_postal
    if departement:
        params["departement"] = departement
    if q:
        params["q"] = q

    try:
        resp = httpx.get(API_URL, params=params, timeout=10,
                         headers={"User-Agent": "homelab-dashboard"})
        resp.raise_for_status()
        data = resp.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise CompanySearchError(str(exc)) from exc

    return {
        "results": [r for r in (_normalize(x, code_postal) for x in data.get("results", [])) if r],
        "total": data.get("total_results", 0),
        "page": data.get("page", page),
        "total_pages": data.get("total_pages", 1),
    }


def _normalize(r: dict, code_postal: str | None) -> dict | None:
    siren = r.get("siren")
    if not siren:
        return None

    # Pour une agence de quartier, l'établissement local compte plus que le siège
    etab = next(
        (e for e in r.get("matching_etablissements") or []
         if not code_postal or e.get("code_postal") == code_postal),
        None,
    ) or r.get("siege") or {}

    directors = []
    for d in r.get("dirigeants") or []:
        if d.get("type_dirigeant") == "personne physique":
            name = " ".join(filter(None, [d.get("prenoms"), d.get("nom")]))
        else:
            name = d.get("denomination")
        if name:
            directors.append(f"{name} ({d['qualite']})" if d.get("qualite") else name)

    return {
        "siren": siren,
        "name": r.get("nom_complet") or r.get("nom_raison_sociale") or siren,
        "address": etab.get("adresse"),
        "postal_code": etab.get("code_postal"),
        "city": etab.get("libelle_commune"),
        "naf": r.get("activite_principale"),
        "created": r.get("date_creation"),
        "headcount": r.get("tranche_effectif_salarie"),
        "directors": directors[:3],
    }
