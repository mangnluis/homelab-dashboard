"""Montants saisis à la française : « 1 200 », « 1 200,50 € », « 1.200,50 », « -350 »."""

import re

# Espaces ordinaires, insécables (U+00A0) et fines insécables (U+202F, utilisées par Intl fr-FR)
_SPACES = re.compile(r"[\s   ']")
_NUMBER = re.compile(r"[+-]?\d+(\.\d+)?")


def parse_amount(value) -> float | None:
    """Renvoie un float, None pour une saisie vide, ValueError si illisible.

    Règles : on retire €, EUR et les espaces ; une virgule est le séparateur
    décimal ; si virgule et point coexistent, le point sert de séparateur de
    milliers (« 1.200,50 ») ; un point seul suivi de 3 chiffres exactement
    (« 1.200 ») est aussi un séparateur de milliers.
    """
    if value is None:
        return None
    if isinstance(value, bool):
        raise ValueError("Montant invalide")
    if isinstance(value, (int, float)):
        return float(value)
    text = str(value).strip()
    text = re.sub(r"(?i)eur(os?)?|€", "", text)
    text = _SPACES.sub("", text).replace("−", "-")  # signe moins typographique
    if not text:
        return None
    if "," in text:
        text = text.replace(".", "").replace(",", ".")
    elif re.fullmatch(r"[+-]?\d{1,3}(\.\d{3})+", text):
        text = text.replace(".", "")
    if not _NUMBER.fullmatch(text):
        raise ValueError(f"Montant illisible : « {value} »")
    return float(text)
