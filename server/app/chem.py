"""Molecules: the model writes a name, PubChem gives the atoms. Proteins and DNA come from the RCSB protein bank.

Only the name leaves this server. A name that isn't found is said to the user: atoms are never taken from the model."""
from __future__ import annotations

import os
import re
from collections import Counter

import httpx
from loguru import logger
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse

from app.geo import NotFound, _Limiter, _cache_get, _cache_put, ask
from app.media import agent
from app.voice_api import same_site

PUBCHEM = os.getenv("PUBCHEM_URL", "https://pubchem.ncbi.nlm.nih.gov/rest/pug")
RCSB_FILES = os.getenv("RCSB_FILES_URL", "https://files.rcsb.org/view")
RCSB_ENTRY = os.getenv("RCSB_ENTRY_URL", "https://data.rcsb.org/rest/v1/core/entry")
RCSB_SEARCH = os.getenv("RCSB_SEARCH_URL", "https://search.rcsb.org/rcsbsearch/v2/query")
PDB_ID = re.compile(r"[0-9][A-Za-z0-9]{3}\Z")
MOST_ATOMS = 400
MOST_RESIDUES = 6000
MOST_HELD = 4000          # atoms of small molecules
BIGGEST = 20_000_000
SMALL_WORDS = {"the", "and", "of", "in", "with", "protein", "structure", "crystal", "human", "complex", "molecule", "chain"}

KNOWN = {"HEM": "Heme", "PO4": "Phosphate", "SO4": "Sulfate", "ATP": "ATP", "ADP": "ADP", "GOL": "Glycerol", "ZN": "Zinc", "CA": "Calcium", "MG": "Magnesium", "FE": "Iron", "NA": "Sodium", "CL": "Chloride", "NAG": "Sugar (NAG)", "CRO": "Chromophore"}
NAMES = {"H": "Hydrogen", "He": "Helium", "Li": "Lithium", "Be": "Beryllium", "B": "Boron", "C": "Carbon", "N": "Nitrogen", "O": "Oxygen", "F": "Fluorine", "Ne": "Neon", "Na": "Sodium", "Mg": "Magnesium",
         "Al": "Aluminium", "Si": "Silicon", "P": "Phosphorus", "S": "Sulfur", "Cl": "Chlorine", "Ar": "Argon", "K": "Potassium", "Ca": "Calcium", "Ti": "Titanium", "Cr": "Chromium", "Mn": "Manganese", "Fe": "Iron",
         "Co": "Cobalt", "Ni": "Nickel", "Cu": "Copper", "Zn": "Zinc", "As": "Arsenic", "Se": "Selenium", "Br": "Bromine", "Ag": "Silver", "Sn": "Tin", "I": "Iodine", "Pt": "Platinum", "Au": "Gold", "Hg": "Mercury", "Pb": "Lead"}

_molecules: dict[str, tuple[float, dict]] = {}
_structures: dict[str, tuple[float, dict]] = {}
_limiters = {"pubchem": _Limiter(), "rcsb": _Limiter()}
GAPS = {"pubchem": 0.22, "rcsb": 0.05}


def _client() -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=15, headers={"User-Agent": agent()}, follow_redirects=True)


async def _ask(http: httpx.AsyncClient, service: str, method: str, url: str, **kw) -> httpx.Response:
    return await ask(http, _limiters[service], GAPS[service], method, url, **kw)


def _said(words: str) -> str:
    """The bank writes everything in capitals."""
    return re.sub(r"\b([abz]-)?(dna|rna|atp|adp|gfp|nmr|hiv|ii|iii|iv)\b", lambda m: m[0].upper(), " ".join(words.split()).capitalize())


def _formula(hill: str | None, atoms: dict) -> str | None:
    """NaCl rather than ClNa: in a simple salt the metal comes first."""
    if atoms["bonds"] or len(atoms["symbols"]) != sum(1 for c in atoms["charges"] if c):
        return hill
    count = Counter(s for _, s in sorted(zip((-c for c in atoms["charges"]), atoms["symbols"])))
    return "".join(f"{s}{n if n > 1 else ''}" for s, n in count.items())


def _elements(atoms: dict) -> list[dict]:
    count = Counter(atoms["symbols"])
    order = sorted(count, key=lambda s: (s != "C", s != "H", s))   # as chemists write a formula
    return [{"key": s, "name": NAMES.get(s, s), "note": f"{count[s]} atom{'' if count[s] == 1 else 's'}"} for s in order]


def _pieces(found: dict) -> list[dict]:
    held = Counter(o["name"] for o in found["others"])
    return [*({"key": c["id"], "name": f"Chain {c['id']}", "note": c["about"] or "Protein"} for c in found["chains"]),
            *({"key": code, "name": KNOWN.get(code, code), "note": f"{n} of them, held by the chains" if n > 1 else "Held by the chains"} for code, n in held.items())]


def read_sdf(text: str) -> dict | None:
    """The atoms and bonds of a V2000 file. Bonds are [from, to, how many, 1 towards you or 6 away], counted from 0."""
    lines = text.splitlines()
    counts = lines[3] if len(lines) > 3 else ""
    if "V2000" not in counts:
        return None
    n, m = int(counts[:3]), int(counts[3:6])
    if not 0 < n <= MOST_ATOMS:
        return None
    atoms = [(line[31:34].strip(), float(line[:10]), float(line[10:20]), float(line[20:30])) for line in lines[4:4 + n]]
    bonds = [[int(line[:3]) - 1, int(line[3:6]) - 1, int(line[6:9]), int(line[9:12].strip() or 0)] for line in lines[4 + n:4 + n + m]]
    if len(atoms) != n or any(not (0 <= a < n and 0 <= b < n) for a, b, *_ in bonds):
        raise ValueError("the file is cut short")
    charges = [0] * n
    for line in lines[4 + n + m:]:
        if line.startswith("M  CHG"):
            pairs = line.split()[3:]
            for at, charge in zip(pairs[::2], pairs[1::2]):
                charges[int(at) - 1] = int(charge)
    return {"symbols": [a[0] for a in atoms], "x": [a[1] for a in atoms], "y": [a[2] for a in atoms], "z": [a[3] for a in atoms], "charges": charges, "bonds": bonds}


async def _sdf(http: httpx.AsyncClient, cid: int, kind: str) -> dict | None:
    res = await _ask(http, "pubchem", "GET", f"{PUBCHEM}/compound/cid/{cid}/record/SDF", params={"record_type": kind})
    if res.status_code in (400, 404):   # some have no flat or no 3D form
        return None
    res.raise_for_status()
    try:
        return read_sdf(res.text)
    except (ValueError, IndexError) as e:
        raise NotFound("PubChem's drawing of it can't be read") from e


async def _molecule(http: httpx.AsyncClient, name: str) -> dict:
    key = name.strip().lower()
    if (cached := _cache_get(_molecules, key)) is not None:
        if "_error" in cached:
            raise NotFound(cached["_error"])
        return cached
    res = await _ask(http, "pubchem", "POST", f"{PUBCHEM}/compound/name/property/Title,MolecularFormula,MolecularWeight,IUPACName/JSON", data={"name": name.strip()})
    if res.status_code in (400, 404):
        msg = f'PubChem has no molecule called "{name}"'
        _cache_put(_molecules, key, {"_error": msg})
        raise NotFound(msg)
    res.raise_for_status()
    about = res.json()["PropertyTable"]["Properties"][0]
    flat, solid = await _sdf(http, about["CID"], "2d"), await _sdf(http, about["CID"], "3d")
    if not flat and not solid:
        raise NotFound(f'PubChem has no drawing of "{name}", or it is too large')
    out = {"name": about.get("Title") or name, "formula": _formula(about.get("MolecularFormula"), flat or solid), "weight": float(about["MolecularWeight"]) if about.get("MolecularWeight") else None,
           "systematic": about.get("IUPACName"), "page": f"https://pubchem.ncbi.nlm.nih.gov/compound/{about['CID']}", "flat": flat, "solid": solid, "structure": None, "parts": _elements(flat or solid), "problem": None}
    _cache_put(_molecules, key, out)
    return out


def _dist2(a: list[float], b: list[float]) -> float:
    return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2


def _bonded(r: dict, nbrs: list[dict]) -> bool:
    if "CA" in r and "N" in r and "C" in r:
        return any(("C" in n and _dist2(r["N"], n["C"]) <= 6.25) or ("N" in n and _dist2(r["C"], n["N"]) <= 6.25) for n in nbrs)
    if ("P" in r or "C4'" in r) and "C1'" in r:
        return any(("O3'" in n and "P" in r and _dist2(r["P"], n["O3'"]) <= 6.25) or ("P" in n and "O3'" in r and _dist2(r["O3'"], n["P"]) <= 6.25) for n in nbrs)
    return False


def _pdb_symbol(line: str, atom: str) -> str:
    if sym := line[76:78].strip():
        return sym.capitalize()
    if line[12] != " " and len(atom) < 4 and atom[:2].capitalize() in NAMES:
        return atom[:2].capitalize()
    return atom[:1].capitalize()


def read_pdb(text: str) -> dict:
    """What a ribbon needs from a PDB file: one point and one direction for each residue, how it is folded, and the small molecules held in it."""
    title, compounds = "", ""
    fold_ranges: dict[str, list[tuple[tuple[int, str], tuple[int, str], str]]] = {}
    residues: dict[tuple, dict] = {}
    hetatms: dict[tuple, dict] = {}
    order: dict[tuple, int] = {}                      # as in the file: the numbers of some run backwards
    for line in text.splitlines():
        kind = line[:6].strip()
        if kind == "TITLE":
            part = line[10:80].strip()
            title = f"{title} {part}" if title and part else (title or part)
        elif kind == "COMPND":
            compounds += line[10:80].strip() + " "
        elif kind in ("HELIX", "SHEET"):
            chain, start, s_ic, end_chain, end, e_ic = (
                (line[19], line[21:25], line[25:26] or " ", line[31:32], line[33:37], line[37:38] or " ")
                if kind == "HELIX" else
                (line[21], line[22:26], line[26:27] or " ", line[32:33], line[33:37], line[37:38] or " ")
            )
            if not end_chain.strip() or end_chain == chain:
                fold_ranges.setdefault(chain, []).append(((int(start), s_ic), (int(end), e_ic), kind[0]))
        elif kind == "ENDMDL":
            break                                     # the first of several models is enough
        elif kind in ("ATOM", "HETATM"):
            alt, atom, name, chain = line[16], line[12:16].strip(), line[17:20].strip(), line[21]
            at = [round(float(line[a:a + 8]), 2) for a in (30, 38, 46)]
            place = (chain, int(line[22:26]), line[26])
            if kind == "HETATM" and name != "MSE":
                if name not in ("HOH", "DOD"):
                    order.setdefault(place, len(order))
                    h = hetatms.setdefault(place, {"name": name, "atoms": {}, "symbols": {}})
                    if alt in " A1" or atom not in h["atoms"]:
                        h["atoms"][atom], h["symbols"][atom] = at, _pdb_symbol(line, atom)
                continue
            order.setdefault(place, len(order))
            r = residues.setdefault(place, {"name": name})
            if alt in " A1" or atom not in r:
                r[atom] = at
            if len(residues) > MOST_RESIDUES:
                raise NotFound("this structure is too large to show here")
    changed = True
    while changed and hetatms:
        changed = False
        by_chain: dict[str, list[dict]] = {}
        for (c, _, _), r in residues.items():
            by_chain.setdefault(c, []).append(r)
        for place in list(hetatms):
            h = hetatms[place]
            if _bonded(h["atoms"], by_chain.get(place[0], ())):
                residues[place] = {"name": h["name"], **h["atoms"]}
                del hetatms[place]
                changed = True
    others, held = [], 0
    for (chain, _, _), h in hetatms.items():
        if held >= MOST_HELD:
            break
        names = list(h["atoms"])[:MOST_HELD - held]
        held += len(names)
        others.append({"name": h["name"], "chain": chain, "symbols": [h["symbols"][a] for a in names], "points": [h["atoms"][a] for a in names]})
    chains: dict[str, dict] = {}
    for (chain, n, ic), r in sorted(residues.items(), key=lambda item: order[item[0]]):
        protein = "CA" in r
        here = r.get("CA") if protein else r.get("C4'")
        if here is None:
            continue
        base = r.get("N1") if r["name"] != "URA" and r["name"][-1] in "AGI" else r.get("N3")
        part = chains.setdefault(chain, {"id": chain, "about": None, "kind": "protein" if protein else "nucleic", "points": [], "sides": [], "folds": "", "names": []})
        if (part["kind"] == "protein") != protein:
            continue
        fold = next((f for lo, hi, f in fold_ranges.get(chain, ()) if lo <= (n, ic) <= hi), "-")
        part["points"].append(here)
        part["sides"].append((r.get("O") if protein else base) or here)
        part["folds"] += fold
        part["names"].append(r["name"])
    for block in re.split(r"MOL_ID:", compounds):
        said, where = re.search(r"MOLECULE:\s*([^;]+)", block), re.search(r"CHAIN:\s*([^;]+)", block)
        for chain in (where[1].split(",") if said and where else []):
            if chain.strip() in chains:
                chains[chain.strip()]["about"] = _said(said[1])
    for part in chains.values():
        if part["kind"] == "nucleic" and (not part["about"] or "*" in part["about"] or "5'-" in part["about"]):   # some only spell out the letters
            names = part["names"]
            kind = "DNA" if any(n in ("DA", "DC", "DG", "DT", "T", "THY") for n in names) else "RNA"
            letters = "".join(n[-1] for n in names)
            part["about"] = f"{kind}, {letters if len(letters) <= 30 else f'{len(letters)} letters'}"
    if not chains:
        raise NotFound("this structure has no chains to show")
    return {"title": _said(title), "chains": list(chains.values()), "others": others}


async def structure(http: httpx.AsyncClient, pdb_id: str) -> dict:
    key = pdb_id.upper()
    if (cached := _cache_get(_structures, key)) is not None:
        return cached
    async with http.stream("GET", f"{RCSB_FILES}/{key}.pdb") as res:
        if res.status_code == 404:
            raise NotFound(f"the protein bank has no file for {key}, or it is too large for this view")
        res.raise_for_status()
        text = bytearray()
        async for piece in res.aiter_bytes():
            text += piece
            if len(text) > BIGGEST:
                raise NotFound("this structure is too large to show here")
    try:
        found = read_pdb(text.decode("latin-1"))
    except (ValueError, IndexError) as e:
        raise NotFound(f"the file of {key} can't be read") from e
    out = {"id": key, **found}
    _cache_put(_structures, key, out)
    return out


async def _search(http: httpx.AsyncClient, words: str) -> list[str]:
    """Entries that have a chain of that name, the closest first. Failing that, entries that mention it."""
    def ask(**how) -> dict:
        return {"query": {"type": "terminal", **how}, "return_type": "entry", "request_options": {"paginate": {"start": 0, "rows": 6}}}
    for body in (ask(service="text", parameters={"attribute": "rcsb_polymer_entity.pdbx_description", "operator": "contains_phrase", "value": words}), ask(service="full_text", parameters={"value": words})):
        res = await _ask(http, "rcsb", "POST", RCSB_SEARCH, json=body)
        if res.status_code == 204:
            continue
        res.raise_for_status()
        if hits := [r["identifier"] for r in res.json().get("result_set") or []]:
            return hits
    raise NotFound(f'the protein bank has nothing called "{words}"')


def _about(found: dict, words: str) -> bool:
    """Whether a structure is of the thing asked for. A wrong number gives a real protein, only another one."""
    said = " ".join([found["title"], *(c["about"] or "" for c in found["chains"])]).lower()
    wanted = [w for w in re.findall(r"[a-z0-9]{3,}", words.lower().replace("haemo", "hemo")) if w not in SMALL_WORDS]
    return not wanted or any(w[:6] in said.replace("haemo", "hemo") for w in wanted)


async def _large(http: httpx.AsyncClient, name: str, pdb_id: str | None) -> dict:
    found, missing = None, None
    for entry in [pdb_id] if pdb_id and PDB_ID.match(pdb_id) else []:
        try:
            found = await structure(http, entry)
        except NotFound as e:
            missing = e
            if ("too large" in str(e) or "no file" in str(e)) and (await _ask(http, "rcsb", "GET", f"{RCSB_ENTRY}/{entry.upper()}")).status_code == 200:
                raise NotFound(f"{name} is too large to show here") from e
    if not found or not _about(found, name):
        found = None
        for entry in await _search(http, name):
            try:
                hit = await structure(http, entry)
            except NotFound as e:
                missing = e
                continue
            if _about(hit, name):
                found = hit
                break
    if not found:
        raise missing or NotFound(f'the protein bank has nothing called "{name}"')
    return {"name": found["title"], "formula": None, "weight": None, "systematic": None, "page": f"https://www.rcsb.org/structure/{found['id']}", "flat": None, "solid": None, "structure": found["id"], "parts": _pieces(found), "problem": None}


async def find(name: str, large: bool, pdb_id: str | None, client: httpx.AsyncClient | None = None) -> dict:
    nothing = {"name": None, "formula": None, "weight": None, "systematic": None, "page": None, "flat": None, "solid": None, "structure": None, "parts": []}
    http = client or _client()
    where = "the protein bank" if large else "PubChem"
    try:
        if not name.strip():
            raise NotFound("it has no name to look up")
        return await (_large(http, name, pdb_id) if large else _molecule(http, name))
    except NotFound as e:
        return {**nothing, "problem": str(e)}
    except httpx.HTTPStatusError as e:
        return {**nothing, "problem": f"{where} answered {e.response.status_code}"}
    except httpx.HTTPError:
        return {**nothing, "problem": f"{where} didn't answer"}
    except (ValueError, KeyError, IndexError, TypeError) as e:
        logger.warning(f"{where} gave an answer that can't be read: {e!r}")
        return {**nothing, "problem": f"{where} gave an answer that can't be read"}
    finally:
        if client is None:
            await http.aclose()


router = APIRouter()


@router.get("/api/structure/{pdb_id}", dependencies=[Depends(same_site)])
async def get_structure(pdb_id: str):
    """A protein or DNA, as points to draw a ribbon through. Too long to keep in every chat."""
    if not PDB_ID.match(pdb_id):
        raise HTTPException(400, "That is not the number of a structure.")
    async with _client() as http:
        try:
            return JSONResponse(await structure(http, pdb_id), headers={"Cache-Control": "private, max-age=604800"})
        except NotFound as e:
            raise HTTPException(404, str(e)) from e
        except httpx.HTTPError as e:
            raise HTTPException(502, "The protein bank didn't answer.") from e
