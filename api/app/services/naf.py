"""Catalogue des types de leads, chacun relié à un code NAF (nomenclature INSEE
rév. 2) pour la recherche via l'API Recherche d'entreprises.

Pour ajouter un type : une ligne (code NAF, libellé court, secteur).
"""

CATALOG: list[tuple[str, str, str]] = [
    # --- Immobilier
    ("68.31Z", "Agences immobilières", "Immobilier"),
    ("68.32A", "Syndics & gestion locative", "Immobilier"),
    ("68.20A", "Location de logements", "Immobilier"),
    ("68.20B", "Location de locaux & terrains", "Immobilier"),
    ("41.10A", "Promoteurs immobiliers", "Immobilier"),
    ("71.11Z", "Architectes", "Immobilier"),
    ("71.12B", "Bureaux d'études & géomètres", "Immobilier"),
    ("71.20B", "Diagnostiqueurs immobiliers", "Immobilier"),
    # --- Juridique, chiffre & finance
    ("69.10Z", "Avocats, notaires & huissiers", "Juridique & finance"),
    ("69.20Z", "Experts-comptables", "Juridique & finance"),
    ("66.22Z", "Courtiers & agents d'assurance", "Juridique & finance"),
    ("66.19B", "Courtiers en crédit & CGP", "Juridique & finance"),
    ("70.22Z", "Cabinets de conseil", "Juridique & finance"),
    # --- Santé
    ("86.21Z", "Médecins généralistes", "Santé"),
    ("86.22C", "Médecins spécialistes", "Santé"),
    ("86.23Z", "Dentistes", "Santé"),
    ("86.90E", "Kinés & podologues", "Santé"),
    ("86.90F", "Ostéopathes & autres praticiens", "Santé"),
    ("47.73Z", "Pharmacies", "Santé"),
    ("47.78A", "Opticiens", "Santé"),
    ("75.00Z", "Vétérinaires", "Santé"),
    # --- Artisans & BTP
    ("43.22A", "Plombiers", "Artisans & BTP"),
    ("43.22B", "Chauffagistes & climatisation", "Artisans & BTP"),
    ("43.21A", "Électriciens", "Artisans & BTP"),
    ("43.34Z", "Peintres & vitriers", "Artisans & BTP"),
    ("43.32A", "Menuisiers", "Artisans & BTP"),
    ("43.99C", "Maçons", "Artisans & BTP"),
    ("43.91B", "Couvreurs", "Artisans & BTP"),
    ("81.30Z", "Paysagistes", "Artisans & BTP"),
    # --- Commerce & restauration
    ("56.10A", "Restaurants", "Commerce & restauration"),
    ("56.10C", "Restauration rapide", "Commerce & restauration"),
    ("56.30Z", "Bars & cafés", "Commerce & restauration"),
    ("10.71C", "Boulangeries-pâtisseries", "Commerce & restauration"),
    ("10.82Z", "Chocolatiers & confiseurs", "Commerce & restauration"),
    ("47.29Z", "Épiceries fines", "Commerce & restauration"),
    ("47.76Z", "Fleuristes", "Commerce & restauration"),
    ("47.71Z", "Boutiques de vêtements", "Commerce & restauration"),
    ("47.77Z", "Bijouteries", "Commerce & restauration"),
    # --- Beauté & bien-être
    ("96.02A", "Coiffeurs", "Beauté & bien-être"),
    ("96.02B", "Instituts de beauté", "Beauté & bien-être"),
    ("96.04Z", "Spas & bien-être", "Beauté & bien-être"),
    ("93.13Z", "Salles de sport", "Beauté & bien-être"),
    # --- Auto & mobilité
    ("45.20A", "Garages automobiles", "Auto & mobilité"),
    ("45.11Z", "Concessionnaires auto", "Auto & mobilité"),
    ("85.53Z", "Auto-écoles", "Auto & mobilité"),
    ("49.32Z", "Taxis & VTC", "Auto & mobilité"),
    # --- Services aux entreprises
    ("62.01Z", "Agences web & dev", "Services B2B"),
    ("73.11Z", "Agences de communication", "Services B2B"),
    ("74.10Z", "Designers", "Services B2B"),
    ("74.20Z", "Photographes", "Services B2B"),
    ("78.10Z", "Cabinets de recrutement", "Services B2B"),
    ("81.21Z", "Entreprises de nettoyage", "Services B2B"),
    ("82.30Z", "Événementiel", "Services B2B"),
    # --- Éducation, loisirs & tourisme
    ("85.59B", "Formation & soutien scolaire", "Éducation & loisirs"),
    ("85.51Z", "Coachs sportifs & écoles de sport", "Éducation & loisirs"),
    ("55.10Z", "Hôtels", "Éducation & loisirs"),
    ("55.20Z", "Gîtes & locations saisonnières", "Éducation & loisirs"),
    ("79.11Z", "Agences de voyage", "Éducation & loisirs"),
]

BY_CODE = {code: label for code, label, _ in CATALOG}


def segment_for(naf: str | None) -> str | None:
    return BY_CODE.get(naf) if naf else None


def grouped() -> list[dict]:
    groups: dict[str, list[dict]] = {}
    for code, label, group in CATALOG:
        groups.setdefault(group, []).append({"naf": code, "label": label})
    return [{"group": g, "items": items} for g, items in groups.items()]
