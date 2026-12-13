"""Molecules from PubChem and structures from the protein bank. Nothing here goes online."""
import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import chem
from app.geo import NotFound
from app.lookups import look_up
from app.spec_writer import DEMO_SPECS
from schemas.components import visual_adapter

SDF = """962
  test

  3  2  0     0  0  0  0  0  0999 V2000
    2.5369   -0.1550    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0
    3.0739    0.1550    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0
    2.0000    0.1550    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0
  1  2  1  1  0  0  0
  1  3  1  0  0  0  0
M  CHG  1   1  -1
M  END
"""
ABOUT = {"PropertyTable": {"Properties": [{"CID": 962, "Title": "Water", "MolecularFormula": "H2O", "MolecularWeight": "18.015", "IUPACName": "oxidane"}]}}


def atom(n, name, residue, chain, number, at, kind="ATOM  ", symbol="C", other=" "):
    return f"{kind}{n:5d} {name:<4}{other}{residue:>3} {chain}{number:4d}    {at[0]:8.3f}{at[1]:8.3f}{at[2]:8.3f}  1.00 10.00          {symbol:>2}"


PDB = "\n".join([
    "TITLE     CRYSTAL STRUCTURE OF HUMAN", "TITLE    2 HAEMOGLOBIN", "COMPND    MOL_ID: 1;", "COMPND   2 MOLECULE: HEMOGLOBIN SUBUNIT ALPHA;", "COMPND   3 CHAIN: A;",
    "HELIX    1   A ALA A    2  ALA A    3  1                                   2",
    *(line for n in range(1, 5) for line in (atom(n, " CA", "ALA", "A", n, (n * 3.8, 0, 0)), atom(n, " O", "ALA", "A", n, (n * 3.8, 1, 0), symbol="O"))),
    atom(9, " CA", "ALA", "A", 4, (99, 0, 0), other="B"),
    atom(10, "FE", "HEM", "A", 90, (1, 2, 3), "HETATM", "FE"), atom(11, " O", "HOH", "A", 91, (1, 2, 3), "HETATM", "O"), "ENDMDL", atom(12, " CA", "ALA", "Z", 1, (0, 0, 0))])


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    monkeypatch.setattr(chem, "_molecules", {})
    monkeypatch.setattr(chem, "_structures", {})


def online(answers, seen=None):
    """`answers` by a piece of the address. Anything else isn't found."""
    def answer(req: httpx.Request):
        if seen is not None:
            seen.append(req)
        for piece, body in answers.items():
            if piece in str(req.url):
                return body(req) if callable(body) else httpx.Response(200, text=body) if isinstance(body, str) else httpx.Response(200, json=body)
        return httpx.Response(404)
    return httpx.AsyncClient(transport=httpx.MockTransport(answer))


@pytest.mark.asyncio
async def test_a_molecule_comes_from_pubchem_and_not_from_the_model():
    seen = []
    http = online({"/property/": ABOUT, "record_type=2d": SDF, "record_type=3d": SDF}, seen)
    found = await chem.find("water", False, None, http)
    assert (found["name"], found["formula"], found["weight"], found["problem"]) == ("Water", "H2O", 18.015, None)
    assert found["flat"]["symbols"] == ["O", "H", "H"] and found["flat"]["charges"] == [-1, 0, 0]
    assert found["flat"]["bonds"] == [[0, 1, 1, 1], [0, 2, 1, 0]]
    assert found["parts"] == [{"key": "H", "name": "Hydrogen", "note": "2 atoms"}, {"key": "O", "name": "Oxygen", "note": "1 atom"}]
    visual_adapter.validate_python({**DEMO_SPECS["molecule"], "found": found})
    await chem.find(" Water", False, None, http)
    assert len(seen) == 3                              # the same name is looked up once
    assert seen[0].content == b"name=water"            # nothing but the name goes out


@pytest.mark.asyncio
async def test_what_is_not_there_is_said():
    assert (await chem.find("unobtainium", False, None, online({})))["problem"] == 'PubChem has no molecule called "unobtainium"'
    assert (await chem.find(" ", False, None, online({})))["problem"] == "it has no name to look up"
    broken = online({"/property/": lambda _: httpx.Response(503)})
    assert (await chem.find("water", False, None, broken))["problem"] == "PubChem answered 503"

    def down(_):
        raise httpx.ConnectTimeout("slow")
    assert (await chem.find("hemoglobin", True, "4HHB", online({"": down})))["problem"] == "the protein bank didn't answer"


def test_a_structure_is_read_into_what_a_ribbon_needs():
    found = chem.read_pdb(PDB)
    chain, = found["chains"]                           # the second model is not read
    assert chain["about"] == "Hemoglobin subunit alpha"
    assert chain["folds"] == "-HH-"
    assert chain["points"][3] == [15.2, 0, 0]          # the first place of an atom that has two
    assert chain["sides"][0] == [3.8, 1, 0]
    assert found["others"] == [{"name": "HEM", "chain": "A", "symbols": ["Fe"], "points": [[1, 2, 3]]}]   # and no water
    with pytest.raises(NotFound):
        chem.read_pdb("TITLE     NOTHING")


@pytest.mark.asyncio
async def test_a_wrong_number_is_not_shown_as_the_thing_asked_for():
    other = PDB.replace("HAEMOGLOBIN", "LYSOZYME").replace("HEMOGLOBIN SUBUNIT ALPHA", "LYSOZYME C")
    hits = {"result_set": [{"identifier": "1LYZ"}, {"identifier": "4HHB"}]}
    http = online({"1LYZ.pdb": other, "4HHB.pdb": PDB, "rcsbsearch": hits})
    assert (await chem.find("hemoglobin", True, "4HHB", http))["structure"] == "4HHB"
    assert (await chem.find("hemoglobin", True, "1LYZ", http))["structure"] == "4HHB"
    assert (await chem.find("haemoglobin", True, "../x", http))["parts"][1] == {"key": "HEM", "name": "Heme", "note": "Held by the chains"}
    none = await chem.find("insulin", True, "1LYZ", http)
    assert none["structure"] is None and none["problem"]


@pytest.mark.asyncio
async def test_a_broken_file_is_said_to_be():
    with pytest.raises(NotFound, match="can't be read"):
        await chem.structure(online({"4HHB.pdb": "HELIX    1   A\n" + PDB}), "4HHB")
    cut = online({"/property/": ABOUT, "record_type": SDF.replace("  1  3  1", "  1  9  1")})
    assert "can't be read" in (await chem.find("water", False, None, cut))["problem"]


@pytest.mark.asyncio
async def test_one_that_is_too_large_is_said_to_be():
    http = online({"/core/entry/4V9D": {}})
    assert (await chem.find("ribosome", True, "4V9D", http))["problem"] == "ribosome is too large to show here"


@pytest.mark.asyncio
async def test_the_lookup_fills_found(monkeypatch):
    async def find(*args):
        return args
    monkeypatch.setattr(chem, "find", find)
    assert await look_up("molecule", DEMO_SPECS["molecule"]) == {"found": ("caffeine", False, None)}
    assert await look_up("score", DEMO_SPECS["score"]) is None


def test_the_page_gets_a_structure_by_its_number(monkeypatch):
    monkeypatch.setattr(chem, "_client", lambda: online({"4HHB.pdb": PDB}))
    app = FastAPI()
    app.include_router(chem.router)
    page = TestClient(app)
    same = {"sec-fetch-site": "same-origin"}
    assert page.get("/api/structure/4hhb", headers=same).json()["id"] == "4HHB"
    assert page.get("/api/structure/9ZZZ", headers=same).status_code == 404
    assert page.get("/api/structure/..%2Fx", headers=same).status_code in (400, 404)
    assert page.get("/api/structure/abcd", headers=same).status_code == 400
    assert page.get("/api/structure/4HHB", headers={"sec-fetch-site": "cross-site"}).status_code == 403


def short_het(n, name, res, chain, num, at):
    return f"HETATM{n:5d} {name:<4} {res:>3} {chain}{num:4d}    {at[0]:8.3f}{at[1]:8.3f}{at[2]:8.3f}  1.00 10.00"


def test_a_changed_residue_stays_in_its_chain():
    lines = [
        "TITLE     GREEN FLUORESCENT",
        "TITLE   10PROTEIN",
        "SHEET    1   A 2 ALA A 100A ALA A 100B  0",
        "SHEET    2   B 2 ALA A   65 ALA B   67  0",
        atom(1, " CA", "SER", "A", 65, (0, 0, 0)),
        atom(2, " C", "SER", "A", 65, (1.3, 0, 0)),
        atom(9, " N", "CRO", "A", 66, (2.6, 0, 0), "HETATM", "N"),
        atom(10, " CA", "CRO", "A", 66, (3.8, 0, 0), "HETATM", "C"),
        atom(11, " C", "CRO", "A", 66, (5.0, 0, 0), "HETATM", "C"),
        atom(12, " O", "CRO", "A", 66, (5.0, 1, 0), "HETATM", "O"),
        atom(3, " CA", "VAL", "A", 67, (7.6, 0, 0)),
        atom(4, " N", "VAL", "A", 67, (6.3, 0, 0)),
        atom(5, " CA", "ALA", "A", 100, (11.4, 0, 0)),
        "ATOM      6  CA  ALA A 100A   15.200   0.000   0.000  1.00 10.00           C",
        "ATOM      7  CA  ALA A 100B   19.000   0.000   0.000  1.00 10.00           C",
        atom(8, " CA", "GLY", "A", 101, (22.8, 0, 0), other="B"),
        short_het(13, "FE", "HEM", "A", 200, (1, 1, 1)),
        short_het(14, "ZN", "ZN", "A", 201, (2, 2, 2)),
        short_het(15, "MG", "MG", "A", 202, (3, 3, 3)),
        short_het(16, "CL", "CL", "A", 203, (4, 4, 4)),
        short_het(17, "BR", "BR", "A", 204, (5, 5, 5)),
        short_het(18, "CA", "CA", "A", 205, (6, 6, 6)),
    ]
    found = chem.read_pdb("\n".join(lines))
    assert found["title"] == "Green fluorescent protein"
    chain, = found["chains"]
    assert chain["names"] == ["SER", "CRO", "VAL", "ALA", "ALA", "ALA", "GLY"]
    assert chain["folds"] == "----SS-"
    assert [o["symbols"][0] for o in found["others"]] == ["Fe", "Zn", "Mg", "Cl", "Br", "Ca"]

    # COMPND wins, older DNA (A,C,G,T) is DNA, URA picks N3
    nuc = "\n".join([
        "COMPND    MOL_ID: 1; MOLECULE: CUSTOM OLIGO; CHAIN: A;",
        "COMPND   2 MOL_ID: 2; MOLECULE: DNA (5'-D(*AP*T)-3'); CHAIN: B;",
        "ATOM      1  C4'   A B   1       0.000   0.000   0.000  1.00 10.00           C",
        "ATOM      2  C4'   T B   2       5.000   0.000   0.000  1.00 10.00           C",
        "ATOM      3  C4' URA A   1       0.000   0.000   0.000  1.00 10.00           C",
        "ATOM      4  N1  URA A   1       9.000   0.000   0.000  1.00 10.00           N",
        "ATOM      5  N3  URA A   1       2.000   0.000   0.000  1.00 10.00           N",
    ])
    nf = chem.read_pdb(nuc)
    by_id = {c["id"]: c for c in nf["chains"]}
    assert by_id["A"]["about"] == "Custom oligo" and by_id["A"]["sides"][0] == [2.0, 0, 0]
    assert by_id["B"]["about"] == "DNA, AT"


@pytest.mark.asyncio
async def test_a_wrong_number_a_busy_service_and_a_broken_answer(monkeypatch):
    monkeypatch.setattr(chem, "GAPS", {"pubchem": 0, "rcsb": 0})
    # empty-chain PDB falls back to _search instead of saying "too large", RNA doesn't match "DNA"
    rna_pdb = "TITLE     RIBOSWITCH\nATOM      1  C4'   U A   1       0.000   0.000   0.000  1.00 10.00           C"
    assert not chem._about(chem.read_pdb(rna_pdb), "DNA")
    http = online({"/core/entry/1BAD": {}, "1BAD.pdb": "TITLE     EMPTY", "4HHB.pdb": PDB, "rcsbsearch": {"result_set": [{"identifier": "4HHB"}]}})
    assert (await chem.find("hemoglobin", True, "1BAD", http))["structure"] == "4HHB"

    # retry on 503, negative cache on 404, non-JSON 200 handled cleanly (S4)
    calls = {"prop": 0, "miss": 0}
    def flaky(req: httpx.Request):
        if "/property/" in str(req.url) and req.content == b"name=water":
            calls["prop"] += 1
            return httpx.Response(503) if calls["prop"] == 1 else httpx.Response(200, json=ABOUT)
        if "/property/" in str(req.url) and req.content == b"name=nope":
            calls["miss"] += 1
            return httpx.Response(404)
        if "record_type=2d" in str(req.url) or "record_type=3d" in str(req.url):
            return httpx.Response(200, text=SDF)
        return httpx.Response(404)
    client = httpx.AsyncClient(transport=httpx.MockTransport(flaky))
    assert (await chem.find("water", False, None, client))["name"] == "Water"
    assert (await chem.find("nope", False, None, client))["problem"]
    assert (await chem.find("nope", False, None, client))["problem"]
    assert calls["miss"] == 1

    bad_json = online({"/property/": httpx.Response(200, text="<html>down</html>")})
    assert (await chem.find("aspirin", False, None, bad_json))["problem"] == "PubChem gave an answer that can't be read"
