import os

# app.db lit DATABASE_URL à l'import. Les tests purs n'ouvrent jamais de
# connexion ; les tests de synchro utilisent TEST_DATABASE_URL s'il est défini.
os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL") or "postgresql+psycopg://test@localhost/test"
