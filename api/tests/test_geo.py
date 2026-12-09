from app.services import geo


def test_round_coord():
    assert geo.round_coord(48.85661, 2.35222) == (48.86, 2.35)


def test_parse_paris_arrondissement():
    raw = {"address": {"suburb": "Paris 11e Arrondissement", "city": "Paris", "country": "France"}}
    assert geo.parse(raw) == {"city": "Paris", "district": "11e arrondissement"}


def test_parse_town_without_district():
    assert geo.parse({"address": {"town": "Annecy"}}) == {"city": "Annecy", "district": None}


def test_parse_district_same_as_city():
    assert geo.parse({"address": {"village": "Ury", "suburb": "Ury"}}) == {"city": "Ury", "district": None}


def test_parse_lyon_quarter():
    raw = {"address": {"city": "Lyon", "city_district": "Lyon 3e Arrondissement"}}
    assert geo.parse(raw)["district"] == "3e arrondissement"


def test_parse_paris_real_nominatim_shape():
    raw = {"address": {"city_block": "Quartier Saint-Ambroise", "suburb": "Paris 11e Arrondissement",
                       "city_district": "Paris", "city": "Paris"}}
    assert geo.parse(raw) == {"city": "Paris", "district": "11e arrondissement"}


def test_parse_skips_neighbourhood_and_keeps_marseille_arrondissement():
    assert geo.parse({"address": {"neighbourhood": "Le Clos", "city_district": "Annecy", "city": "Annecy"}})["district"] is None
    raw = {"address": {"quarter": "Belsunce", "suburb": "1er Arrondissement", "city": "Marseille"}}
    assert geo.parse(raw)["district"] == "1er arrondissement"
