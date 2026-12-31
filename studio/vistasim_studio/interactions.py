"""Bind inline scene mechanisms to Studio without loading scene-supplied code."""

import xml.etree.ElementTree as ET
from collections import defaultdict

import mujoco as mj
import numpy as np


def validate_flex(node):
    kind = node.get("type")
    if kind not in ("grid", "direct") or not node.get("name"):
        raise ValueError("Only named inline grids and direct flexes are supported")
    if any(c.tag not in ("contact", "edge", "pin", "elasticity") or len(c) for c in node):
        raise ValueError("Unsupported flex element")
    if kind == "grid":
        counts = list(map(int, node.get("count", "").split()))
        if len(counts) != 3 or min(counts) < 1 or max(counts) > 8192:
            raise ValueError("Invalid flex grid")
        size = counts[0] * counts[1] * counts[2]
    else:
        size, extra = divmod(len(node.get("point", "").split()), 3)
        if extra or len(node.get("element", "").split()) > 200000:
            raise ValueError("Invalid flex topology")
    if not 1 <= size <= 8192:
        raise ValueError("Invalid flex size")
    return size


class Inventory:
    def __init__(self, world, raw, rows, assets, keys):
        self.rows = rows
        self.flex = {}
        self.bounds = {}
        self.parts = {}
        self.actions = {}
        self.links = defaultdict(set)
        self.bodies = {b.get("name"): b for b in world.iter("body") if b.get("name")}
        self.dynamic = {
            k
            for k, b in self.bodies.items()
            if b.find("joint") is not None or b.find("freejoint") is not None
        }
        self.follow = set()
        self.guides = {}
        self.threads = {}
        self.joints = {j.get("name"): k for k, b in self.bodies.items() for j in b.findall("joint")}
        for k, r in rows.items():
            asset = assets.get(k, {})
            body = r.get("body")
            if body in self.bodies and body != k and k in keys and body in keys:
                self.parts.setdefault(body, {"owner": body.partition("/")[0], "root": body}).setdefault(
                    "followers", []
                ).append(k)
            if body in self.bodies and body != k and k in keys and body not in keys:
                self.parts[body] = {"owner": k, "root": k}
                keys[body] = keys[k]
            if body in self.bodies and body not in self.dynamic:
                self.follow.add(body)
            subparts = asset.get("interaction", {}).get("subparts", {})
            for part, name in r.get("part_bodies", {}).items():
                if name not in self.bodies or name == body:
                    continue
                origin = (
                    subparts.get(name, {}).get("pivot") or r.get("lever", {}).get("pivot") or asset["at"]
                )
                self.parts.setdefault(name, {"owner": k, "parts": [], "origin": origin})["parts"].append(
                    part
                )
                keys[name] = np.array(origin)
            if k + "/guide" in self.dynamic and body and r.get("power", {}).get("depth"):
                self.guides[body] = (k + "/guide", float(r["power"]["depth"]))
            if k + "/thread" in self.dynamic and body:
                self.threads[body] = k + "/thread"
            if k + "/power" in self.dynamic and not r.get("function"):
                self.actions[k] = {"kind": "switch", "buttons": [k + "/power"]}
            for b in r.get("rotors", []):
                if b["body"] in self.bodies:
                    self.parts[b["body"]] = {"owner": k, "parts": b["parts"], "origin": b["at"]}
                    keys[b["body"]] = np.array(b["at"])
            for b in r.get("buttons", []):
                if b["name"] in self.bodies:
                    self.parts[b["name"]] = {"owner": k, "parts": [b["part"]], "origin": b["origin"]}
                    keys[b["name"]] = np.array(b["origin"])
            if r.get("function"):
                self.actions[k] = {
                    "kind": r["function"],
                    "buttons": [b["name"] for b in r.get("buttons", []) if b["name"] in self.dynamic],
                }
            elif r.get("kind") in ("faucet", "tap"):
                valves = [
                    rows[d]["body"]
                    for d in r.get("assembly", {}).get("doors", [])
                    if rows.get(d, {}).get("kind") == "valve" and rows[d].get("body") in self.dynamic
                ]
                if valves:
                    self.actions[k] = {"kind": "valve", "buttons": valves}
            for f in [r, *r.get("seats", [])]:
                name = f.get("flex")
                if not name:
                    continue
                self.flex[name] = f
                self.parts[name] = {
                    "owner": k,
                    "model": f["model"],
                    "strands": f.get("strands", []),
                    "parts": [f["part"]] if f is not r else None,
                }
                if "aabb" in asset and f is r:
                    self.bounds[name] = np.asarray(asset["aabb"])
                if f is not r:
                    self.link(name, k)
        counts = {e.get("name"): validate_flex(e) for e in world.iter("flexcomp")}
        # Derive cloth triangles from the solver mesh. Several packs omit
        # rendering hints even though their physical topology is complete.
        for node in world.iter("flexcomp"):
            name = node.get("name")
            if self.flex.get(name, {}).get("model") != "cloth" or node.get("dim") != "2":
                continue
            if node.get("type") == "grid":
                shape = [n for n in map(int, node.get("count").split()) if n > 1]
                if len(shape) == 2:
                    self.parts[name]["sheet"] = {"sheet_grid": shape}
            else:
                indices = list(map(int, node.get("element", "").split()))
                if (
                    indices
                    and len(indices) % 3 == 0
                    and min(indices) >= 0
                    and max(indices) < counts[name]
                ):
                    self.parts[name]["sheet"] = {
                        "shell_faces": [indices[i : i + 3] for i in range(0, len(indices), 3)]
                    }
        if sum(counts.values()) > 16384:
            raise ValueError("Scene flex budget exceeded")
        self.flex = {k: v for k, v in self.flex.items() if k in counts}
        self.vertex = {f"{k}_{i}": k for k, n in counts.items() for i in range(n)}
        tree = ET.fromstring(raw)
        self.constraints = []
        for e in tree.findall("equality/*"):
            if len(e) or e.tag not in ("connect", "weld", "joint"):
                continue
            if e.tag == "joint":
                pair = [self.joints.get(e.get(attr)) for attr in ("joint1", "joint2")]
            else:
                pair = [e.get(attr) for attr in ("body1", "body2")]
                pair = [self.vertex.get(k, k) for k in pair]
            if e.get("name", "").startswith("rest_"):
                # Release a stored prop when picked; keep it attached to its moving support otherwise.
                self.links[pair[1]].add(pair[0])
            elif e.tag == "joint" or e.tag == "connect" or e.get("name", "").startswith("thread_"):
                self.link(*pair)
            self.constraints.append((e, pair))
        self.contact = [
            e for e in tree.findall("contact/*") if not len(e) and e.tag in ("pair", "exclude")
        ]

    def link(self, a, b):
        if a and b:
            self.links[a].add(b)
            self.links[b].add(a)

    def expand(self, keys, movable):
        active = set(keys)
        while True:
            owners = {k.partition("/")[0] for k in active}
            more = {k for k in movable if k.partition("/")[0] in owners}
            more.update(b for a in active for b in self.links.get(a, ()) if b in movable)
            if more <= active:
                return active
            active.update(more)

    def install(self, xml, world, active, released):
        for parent in [world, *world.iter("body")]:
            for node in parent.findall("flexcomp"):
                if node.get("name") not in active:
                    parent.remove(node)
        if self.contact:
            ET.SubElement(xml, "contact").extend(self.contact)
        eq = ET.SubElement(xml, "equality")
        for e, pair in self.constraints:
            if not active.intersection(pair):
                continue
            if e.get("name", "").endswith("/seat") and any(
                body in released and guide == pair[0] for body, (guide, _) in self.guides.items()
            ):
                continue
            if e.get("name", "").startswith("rest_") and pair[0] in released:
                continue
            if e.tag == "joint" and any(k and k not in active for k in pair):
                continue
            if any(k in self.flex and k not in active for k in pair):
                continue
            eq.append(e)


def chord_forces(position, velocity, i, j, rest, k, damping):
    gap = position[i] - position[j]
    length = np.linalg.norm(gap, axis=1)
    axis = gap / np.maximum(length[:, None], 1e-7)
    rate = np.sum((velocity[i] - velocity[j]) * axis, axis=1)
    return -axis * (k * (length - rest) + damping * rate)[:, None]


class Deformation:
    def __init__(self, m, data, inventory):
        self.m, self.d = m, data
        self.slices = {
            mj.mj_id2name(m, mj.mjtObj.mjOBJ_FLEX, i): slice(int(a), int(a + n))
            for i, (a, n) in enumerate(zip(m.flex_vertadr, m.flex_vertnum))
        }
        rows = {k: inventory.flex[k] for k in self.slices}
        self.air_loss = []
        self.bend = []
        for r in rows.values():
            if "flex" in r and r.get("air_loss_s"):
                nodes = m.flex_vertbodyid[self.slices[r["flex"]]]
                ids = nodes[nodes > 0]
                self.air_loss.append((ids, m.body_mass[ids, None] * r["air_loss_s"]))
            if "bending_Nm2" in r and "flex" in r:
                ids = m.flex_vertbodyid[self.slices[r["flex"]]]
                cap = 0.025 * r["mass_kg"] / len(ids) / m.opt.timestep**2
                loss = (
                    r["mass_kg"]
                    / len(ids)
                    * min(0.12 / m.opt.timestep, r.get("line_loss_m2_s", 0.0) / r["pitch_m"] ** 2)
                )
                for strand in r.get("strands", [{"start": 0, "end": len(ids)}]):
                    segment = slice(strand["start"], strand["end"])
                    self.bend.append(
                        (
                            r["flex"],
                            segment,
                            ids[segment],
                            min(cap, r["bending_Nm2"] / r["pitch_m"] ** 3),
                            loss,
                        )
                    )
        # Mesh coordinates refer to the rest shape before the contact preload.
        mj.mj_forward(m, self.d)
        self.rest = {name: self.points(name).tolist() for name in self.slices}
        self.coils = []
        for row in rows.values():
            coil = row.get("coil_memory")
            if not coil or not row.get("flex"):
                continue
            name = row["flex"]
            point = np.asarray(self.rest[name])
            ids = m.flex_vertbodyid[self.slices[name]]
            spans = coil["spans"]
            i = np.concatenate([np.arange(len(ids) - step) for step in spans])
            j = np.concatenate([np.arange(step, len(ids)) for step in spans])
            # Bound the combined explicit elastic and viscous contributions.
            cap = row["mass_kg"] / len(ids) / len(spans) / m.opt.timestep
            self.coils.append(
                (
                    name,
                    ids,
                    i,
                    j,
                    np.linalg.norm(point[i] - point[j], axis=1),
                    min(coil["stiffness_N_m"], 0.18 * cap / m.opt.timestep),
                    min(coil["damping_Ns_m"], 0.30 * cap),
                )
            )
        self.pull = None

    def points(self, name):
        return self.d.flexvert_xpos[self.slices[name]]

    def resume(self, old):
        for name in self.slices.keys() & old.slices.keys():
            before = old.m.flex_vertbodyid[old.slices[name]]
            after = self.m.flex_vertbodyid[self.slices[name]]
            for a, b in zip(before, after):
                if not a or not b:
                    continue
                for j in range(self.m.body_jntnum[b]):
                    src = old.d.joint(old.m.body_jntadr[a] + j)
                    dst = self.d.joint(self.m.body_jntadr[b] + j)
                    dst.qpos[:] = src.qpos
                    dst.qvel[:] = src.qvel
        self.pull = old.pull

    def drag(self, name, start, target, material):
        if not self.pull or self.pull[:2] != (name, tuple(start)):
            ids = self.m.flex_vertbodyid[self.slices[name]]
            dist = np.linalg.norm(self.points(name) - start, axis=1)
            weights = np.zeros(len(ids))
            if material:
                for i, w in material:
                    if not isinstance(i, int) or not 0 <= i < len(ids) or not 0 <= w <= 1:
                        raise ValueError("Invalid material point")
                    weights[i] += w
                weights[ids == 0] = 0
            if weights.sum() < 1e-6:
                free = np.flatnonzero(ids)
                if not len(free):
                    raise ValueError("All nodes are fixed")
                near = free[dist[free].argsort()[:3]]
                weights[near] = 1 / (dist[near] ** 2 + 1e-5)
            weights /= weights.sum()
            indices = np.flatnonzero(weights)
            w = weights[indices]
            offset = w @ self.points(name)[indices] - start
            self.pull = (name, tuple(start), indices, w, offset, target)
        else:
            self.pull = (*self.pull[:-1], target)

    def forces(self):
        self._internal()
        if self.pull:
            key, _, idx, weights, offset, target = self.pull
            ids = self.m.flex_vertbodyid[self.slices[key]][idx]
            self._pull_textile(ids, weights, target + offset)

    def _pull_textile(self, ids, weights, target):
        # The force is conjugate to a single weighted material point.
        # Apply one bounded force, independent of mesh resolution.
        d = self.d
        mass = 1 / ((weights**2) @ (1 / self.m.body_mass[ids]))
        k = min(0.22 * mass / self.m.opt.timestep**2, np.clip(2400 * mass, 50, 8500))
        delta = target - weights @ d.xpos[ids]
        speed = weights @ d.cvel[ids, 3:]
        force = k * delta - 1.6 * np.sqrt(k * mass) * speed
        force /= max(1.0, np.linalg.norm(force) / min(240, max(3, mass * 75)))
        d.xfrc_applied[ids, :3] += weights[:, None] * force

    def _internal(self):
        _m, d = self.m, self.d
        for ids, loss in self.air_loss:
            d.xfrc_applied[ids, :3] -= loss * d.cvel[ids, 3:]
        for name, segment, ids, k, loss in self.bend:
            # Kelvin-Voigt bending dissipation acts on curvature rate. Only
            # relative motion is damped, so translation remains unconstrained.
            velocity = d.cvel[ids, 3:]
            curvature = np.diff(self.points(name)[segment] + 0.002 * velocity, n=2, axis=0)
            forces = -k * np.diff(np.pad(curvature, ((2, 2), (0, 0))), n=2, axis=0)
            if loss:
                # Relative rates only. At a seam both endpoints receive
                # equal and opposite impulses. Never couple separate strands.
                impulses = loss * np.diff(velocity, axis=0)
                forces[:-1] += impulses
                forces[1:] -= impulses
            np.add.at(d.xfrc_applied[:, :3], ids, forces)
        for name, ids, i, j, rest, k, damping in self.coils:
            force = chord_forces(self.points(name), d.cvel[ids, 3:], i, j, rest, k, damping)
            np.add.at(d.xfrc_applied[:, :3], ids[i], force)
            np.add.at(d.xfrc_applied[:, :3], ids[j], -force)
