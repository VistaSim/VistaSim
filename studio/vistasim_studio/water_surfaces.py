"""Infer open vessels from the original triangle soup, never collision boxes.

The spill elevation and volume curve are measured from the mesh. Discharge,
trap fill and cistern capacity are explicitly labelled estimates. Neither an
unconfirmed button nor a flat mesh can acquire a synthetic toilet animation.
"""

import heapq
import re
import xml.etree.ElementTree as ET
from hashlib import sha256

import numpy as np
from scipy.ndimage import binary_dilation, label


def _depth(z):
    """Priority flood. Both holes in the mesh and grid edges are open to air."""
    floor = np.where(np.isfinite(z), z, np.nanmin(z))
    border = ~np.isfinite(z)
    border[[0, -1], :] = border[:, [0, -1]] = True
    spill = floor.copy()
    queue = [(floor[y, x], y, x) for y, x in zip(*np.where(border))]
    heapq.heapify(queue)
    while queue:
        h, y, x = heapq.heappop(queue)
        for v, u in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
            if 0 <= v < z.shape[0] and 0 <= u < z.shape[1] and not border[v, u]:
                border[v, u] = True
                spill[v, u] = max(h, floor[v, u])
                heapq.heappush(queue, (spill[v, u], v, u))
    return spill - floor


def _vessels(vertices, kind, drains):

    lower, upper = vertices.min(axis=0), vertices.max(axis=0)
    span = (upper - lower)[:2]
    if min(span) <= 0:
        return None
    # A coarse grid could miss a thin divider and let a faucet fill two
    # independent sinks. A small cell captures typical ceramic partitions.
    nx, ny = (int(n) for n in np.clip(np.ceil(span / 0.007), 24, 192))
    dx, dy = (span / [nx, ny]).tolist()
    x, y = np.meshgrid(lower[0] + dx * (0.5 + np.arange(nx)), lower[1] + dy * (0.5 + np.arange(ny)))
    # Rasterize the highest intersected triangle at each cell centre.
    z = np.full(x.shape, np.nan)
    for a, b, c in vertices.reshape(-1, 3, 3):
        ux, uy, uz = b - a
        vx, vy, vz = c - a
        det = ux * vy - uy * vx
        if abs(det) < 1e-13:
            continue
        i, j = np.searchsorted(x[0], [min(a[0], b[0], c[0]), max(a[0], b[0], c[0])])
        k, l = np.searchsorted(y[:, 0], [min(a[1], b[1], c[1]), max(a[1], b[1], c[1])])
        if i == j or k == l:
            continue
        sl = np.s_[k:l, i:j]
        u, v = x[sl] - a[0], y[sl] - a[1]
        p, q = (u * vy - v * vx) / det, (v * ux - u * uy) / det
        hit = (p >= -1e-8) & (q >= -1e-8) & (p + q <= 1.00000001)
        z[sl] = np.fmax(z[sl], np.where(hit, a[2] + p * uz + q * vz, np.nan))
    z = np.round(z, 6)
    depth = _depth(z)
    # Separate neighboring cavities joined only at the overflow lip. Use
    # the lower of the shared crest and the external rim for each outlet.
    regions, count = label(depth > 0.001)
    areas = []
    for i in range(1, count + 1):
        region = regions == i
        core, n = label(region & (depth > 0.015))
        lobes = [core == j for j in range(1, n + 1) if (core == j).sum() >= 12]
        if len(lobes) < 2:
            areas.append(region)
        else:
            areas.extend(lobes)
    for mask in sorted(areas, key=lambda m: -depth[m].sum()):
        rim = float(np.min((z + depth)[mask]))
        edge = binary_dilation(mask) & ~mask & np.isfinite(z)
        if edge.any():
            rim = min(rim, float(z[edge].min()))
        mask &= z < rim
        capacity = float((rim - z[mask]).sum() * dx * dy * 1000)
        if capacity < 0.1 or mask.sum() < 12 or rim - np.min(z[mask]) < 0.015:
            continue
        base = float(np.min(z[mask]))
        connected = []
        for key, point in drains:
            u, v = np.floor((point[:2] - lower[:2]) / [dx, dy]).astype(int)
            if (
                0 <= u < nx
                and 0 <= v < ny
                and mask[v, u]
                and base - 0.035 < point[2] < rim
                and key not in connected
            ):
                connected.append(key)
        toilet = kind == "toilet"
        # A gravity outlet is allowed only with waste fitting evidence. Toilet
        # traps use their own flow curve once an associated cistern is found.
        yield {
            "kind": kind,
            "origin": lower[:2].tolist(),
            "dx": dx,
            "dy": dy,
            "nx": nx,
            "ny": ny,
            "rim": rim,
            "bottom": base,
            "heights": [float(v) if take else None for v, take in zip(z.flat, mask.flat)],
            "capacity_l": capacity,
            "drains": connected,
            "drain_lps": 0.32 if connected and not toilet else 0.0,
            "initial_l": min(1.4, 0.18 * capacity) if toilet else 0.0,
            "flow_basis": "estimated",
        }


def _flush(basin, key, buttons, tank_l):
    z = np.asarray(basin["heights"], dtype=float).reshape(basin["ny"], -1)
    cells = np.argwhere(np.isfinite(z) & (z < basin["rim"] - 0.024))
    if len(cells) < 12:
        return None
    xy = basin["origin"] + (cells[:, ::-1] + 0.5) * [basin["dx"], basin["dy"]]
    center = xy.mean(axis=0)
    offset = xy - center
    # Approximate a rim wash at measured inner-wall locations. No jets in
    # the lid or seat; the actual stream still has to strike the bowl.
    jets, directions = [], []
    for angle in np.arange(12) * np.pi / 6:
        axis = np.array([np.cos(angle), np.sin(angle)])
        radial = offset @ axis
        i = np.argmax(radial - 2 * abs(offset @ [-axis[1], axis[0]]))
        if radial[i] <= 0.025:
            return None
        jets.append([*xy[i].tolist(), basin["rim"] - 0.009])
        travel = -0.68 * axis + 0.53 * np.array([-axis[1], axis[0]])
        directions.append([*travel.tolist(), -np.sqrt(1 - travel @ travel).item()])
    dose = min(4.5, 0.65 * tank_l, 0.6 * basin["capacity_l"])
    if dose < 0.1:
        return None
    return {
        "kind": "flush",
        "buttons": buttons,
        "basin": key,
        "handheld": False,
        "pivot": buttons[0]["origin"],
        "origin": [*center.tolist(), basin["rim"]],
        "direction": [0.0, 0.0, -1.0],
        "jets": jets,
        "directions": directions,
        "speed": 1.1,
        "duration": 1.25,
        "cooldown": 2.6,
        "capacity": dose * 60 / 1.25,
        "litres_per_cycle": dose,
        "flow_basis": "estimated",
    }


def build(doc, report, geometry, xml):
    if sha256(geometry).hexdigest() != doc["geometry_sha256"]:
        raise ValueError("Changed water surface geometry")
    basins, flush, unresolved, bounds = {}, {}, {}, {}
    assets = doc["assets"]

    def fixed_asset(key):
        row = report["objects"].get(key, {})
        return (
            row.get("validated") is True
            and row.get("kind") == assets[key]["kind"]
            and row.get("model") in (None, "static", "functional")
            and not any(row.get(k) for k in ("body", "links", "flex"))
        )

    drains = {k: np.array(a["at"]) for k, a in assets.items() if a["kind"] == "drain" and fixed_asset(k)}
    for key, asset in assets.items():
        kind = asset["kind"]
        if kind not in {"bathtub", "toilet", "sink", "basin", "washbasin", "toilet_cistern"}:
            continue
        # Heights are in world space. A movable vessel would require a
        # local free surface and a spill solver tied to its live pose.
        if not fixed_asset(key):
            continue
        vertices = []
        waste = list(drains.items())
        for g in doc["geom"]:
            if g["owner"] != key or g["link"] != "base":
                continue
            part = np.frombuffer(geometry, "<f4", g["n"] * 8, g["offset"]).reshape(-1, 8)[:, :3]
            part = part + asset["links"]["base"]["origin"]
            vertices.append(part)
            if re.search(r"\b(waste|strainer|drain)\b", g["name"].replace("_", " "), re.IGNORECASE):
                waste.append((key, part.mean(axis=0)))
        if not vertices:
            continue
        points = np.concatenate(vertices)
        if len(points) % 3 or not np.isfinite(points).all():
            raise ValueError("Invalid vessel triangles")
        bounds[key] = points.min(axis=0), points.max(axis=0)
        if kind != "toilet_cistern":
            for number, pool in enumerate(_vessels(points, kind, waste)):
                identifier = key if number == 0 else f"{key}/cavity-{number + 1}"
                if identifier in basins or (number and identifier in assets):
                    raise ValueError("Ambiguous water volume identifier")
                basins[identifier] = dict(pool, owner=key)
    joints = {e.get("name"): e for e in ET.fromstring(xml).iter("joint")}
    for key, row in report["objects"].items():
        if row.get("function") != "flush" and assets[key]["kind"] != "toilet_cistern":
            continue
        unresolved[key] = "Missing validated spring button or unique adjacent recessed bowl"
        if key not in bounds or row.get("function") != "flush" or not row.get("buttons"):
            continue
        buttons = []
        for b in row["buttons"]:
            if sum(g["owner"] == key and g["name"] == b["part"] for g in doc["geom"]) != 1:
                break
            j = joints.get(b["name"])
            if j is None or j.get("type") != "slide" or float(j.get("stiffness", 0)) <= 0:
                break
            lo, hi = map(float, j.get("range", "0 0").split())
            if lo != 0 or not 0.002 < hi <= 0.015:
                break
            buttons.append(dict(b, limit=hi, force=min(4.0, float(j.get("stiffness")) * hi * 1.12)))
        if len(buttons) != len(row["buttons"]):
            continue
        lower, upper = bounds[key]
        candidates = []
        for owner, basin in basins.items():
            if basin["kind"] != "toilet":
                continue
            low, high = bounds[basin["owner"]]
            gap = np.maximum(lower - high, low - upper)
            if np.linalg.norm(np.maximum(gap, 0.0)) < 0.045 and upper[2] > high[2]:
                candidates.append(owner)
        if len(candidates) == 1:
            owner = candidates[0]
            if item := _flush(basins[owner], owner, buttons, float(np.prod(upper - lower) * 1000)):
                flush[key] = item
                del unresolved[key]
    return {"basins": basins, "flush": flush, "unresolved_flush": unresolved}
