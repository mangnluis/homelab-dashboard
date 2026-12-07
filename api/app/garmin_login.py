"""Connexion unique à Garmin Connect, en interactif.

    docker compose run --rm worker python -m app.garmin_login

Demande l'email, le mot de passe (saisie masquée) et le code de double
authentification si ton compte en a un. Seuls des jetons de session sont
enregistrés (volume Docker garmin_tokens) : le mot de passe n'est stocké nulle part.
"""

import os
import sys
from getpass import getpass

TOKENSTORE = os.getenv("GARMIN_TOKENSTORE", "/data/garmin")


def main() -> int:
    from garminconnect import Garmin, GarminConnectAuthenticationError

    os.makedirs(TOKENSTORE, exist_ok=True)
    print("=== Connexion Garmin Connect ===\n")
    email = input("Email Garmin : ").strip()
    password = getpass("Mot de passe (la saisie reste invisible) : ")

    client = Garmin(
        email,
        password,
        prompt_mfa=lambda: input("Code de vérification reçu (MFA) : ").strip(),
    )
    try:
        client.login(TOKENSTORE)
    except GarminConnectAuthenticationError as exc:
        print(f"\nÉchec de l'authentification : {exc}")
        return 1
    except Exception as exc:  # réseau, blocage Cloudflare, etc.
        print(f"\nÉchec de la connexion : {type(exc).__name__}: {exc}")
        return 1

    try:
        client.client.dump(TOKENSTORE)
    except Exception:
        pass

    if not any(os.scandir(TOKENSTORE)):
        print("\nConnecté, mais aucun jeton n'a été enregistré : la synchro ne pourra pas se reconnecter.")
        return 1

    name = client.get_full_name() or email
    print(f"\nConnecté en tant que {name}. Jetons enregistrés, le worker peut synchroniser.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
