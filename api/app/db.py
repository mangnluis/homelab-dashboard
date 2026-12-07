import os
import time

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import DeclarativeBase, sessionmaker

DATABASE_URL = os.environ["DATABASE_URL"]

# pool_pre_ping + recycle : les connexions survivent à un redémarrage de Postgres
engine = create_engine(DATABASE_URL, pool_pre_ping=True, pool_recycle=1800)
SessionLocal = sessionmaker(bind=engine, autoflush=False)


class Base(DeclarativeBase):
    pass


def wait_for_db(timeout_s: int = 120) -> None:
    """Au reboot du serveur, Docker relance tout en même temps : on attend que
    Postgres réponde plutôt que de planter en boucle."""
    deadline = time.monotonic() + timeout_s
    while True:
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            return
        except OperationalError:
            if time.monotonic() > deadline:
                raise
            time.sleep(2)


def sync_schema() -> None:
    """Mini-migration : create_all() crée les tables manquantes mais ne touche pas
    aux tables existantes. On ajoute donc ici, pour chaque modèle, les colonnes
    (nullables) apparues depuis. Suffisant tant qu'on ne fait qu'ajouter des
    colonnes ; passer à Alembic pour des changements plus lourds."""
    wait_for_db()
    Base.metadata.create_all(engine)
    insp = inspect(engine)
    existing_tables = set(insp.get_table_names())
    with engine.begin() as conn:
        for table in Base.metadata.sorted_tables:
            if table.name not in existing_tables:
                continue
            existing = {c["name"] for c in insp.get_columns(table.name)}
            for col in table.columns:
                if col.name in existing or col.primary_key or not col.nullable:
                    continue
                ddl = col.type.compile(dialect=engine.dialect)
                conn.execute(text(f'ALTER TABLE {table.name} ADD COLUMN "{col.name}" {ddl}'))


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
