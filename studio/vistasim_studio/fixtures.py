"""Joint-driven switches, estimated discharge and measured vessel geometry."""

import re

import numpy as np
from scipy.spatial.transform import Rotation

from .devices import vessels
from .water_surfaces import build


def _vector(v):
    a = np.asarray(v, float)
    if a.shape != (3,) or not np.isfinite(a).all():
        raise ValueError("Expected a finite XYZ vector")
    return a


def _center(shape):
    return _vector(shape["at"])


def _basis(shape):
    return Rotation.from_euler("xyz", shape.get("rpy", [0, 0, shape.get("yaw", 0)])).as_matrix()


def _endpoints(shape):
    offset = _basis(shape)[:, 2] * shape["size"][1] / 2
    return np.stack((_center(shape) - offset, _center(shape) + offset))


def _face(shape, reference):
    """Orient the thin face away from the measured body or support."""
    size = shape["size"]
    if shape["shape"] == "cylinder":
        normal = _basis(shape)[:, 2]
        depth = size[1]
    elif shape["shape"] == "box":
        axis = int(np.argmin(size))
        normal = _basis(shape)[:, axis]
        depth = size[axis]
    else:
        raise ValueError("Outlet needs a supported contact face")
    if normal @ reference < 0:
        normal = -normal
    return _center(shape) + normal * depth / 2, normal


def _link(asset):
    return asset["links"]["base"]


def _faucet(link):
    """Use the aerator or the distal underside of a projecting spout."""
    parts = link["parts"]
    shapes = link["collision"]
    if len(shapes) != len(parts):
        raise ValueError("Ambiguous faucet part binding")
    tips = [
        i for i, s in enumerate(parts) if re.search("aerator|outlet|起泡器|出水口", s, re.IGNORECASE)
    ]
    down = np.array([0.0, 0.0, -1.0])
    if len(tips) == 1:
        origin, axis = _face(shapes[tips[0]], down)
        if axis[2] > -0.1:
            raise ValueError("Unresolved aerator orientation")
        return [origin], axis, "aerator"
    spouts = [i for i, s in enumerate(parts) if re.search("spout|出水管|龙头嘴", s, re.IGNORECASE)]
    if len(spouts) > 1:
        mouths = [i for i in spouts if re.search(r"(?:^|[ _-])mouth$", parts[i], re.IGNORECASE)]
        if len(mouths) == 1:
            mouth = shapes[mouths[0]]
            if mouth["shape"] == "box" and abs(_basis(mouth)[2, 2]) > 0.999:
                return [_center(mouth) + down * mouth["size"][2] / 2], down, "spout_mouth"
    if len(spouts) != 1:
        raise ValueError("No unique emitter on faucet")
    spout = shapes[spouts[0]]
    center = _center(spout)
    others = np.asarray([_center(s) for s in shapes if s is not spout])
    if not len(others):
        raise ValueError("No spout support")
    if spout["shape"] == "cylinder":
        ends = _endpoints(spout)
        dist = np.linalg.norm(ends[:, None] - others, axis=-1).min(1)
        return [ends[dist.argmax()]], down, "spout_end"
    if spout["shape"] != "box":
        raise ValueError("Unsupported spout")
    j = int(np.argmax(spout["size"]))
    tangent = _basis(spout)[:, j]
    sign = 1 if tangent @ (center - others.mean(0)) > 0 else -1
    origin, _ = _face(spout, down)
    return [origin + sign * 0.4 * tangent * spout["size"][j]], down, "spout_underside"


def outlet(asset):
    link = _link(asset)
    try:
        jets, axis, _ = _faucet(link)
        return np.asarray(jets[0]), axis
    except ValueError:
        # Some packs merge all the bend segments into one visible part.
        # Estimate the distal end opposite the valve on the raised neck.
        shapes = link.get("collision", [])
        if shapes:
            pts = np.array([_center(s) for s in shapes])
            top = pts[pts[:, 2] >= np.mean(pts[:, 2])]
            foot = pts[pts[:, 2].argmin()]
            end = top[np.argmax(np.linalg.norm(top[:, :2] - foot[:2], axis=1))]
            return end, np.array([0.0, 0.0, -1.0])
        return np.asarray(asset["at"]), np.array([0.0, 0.0, -1.0])


def coffee_outlets(scene, doc, inventory):
    """Only expose dispensing when the pack identifies the spout geometry."""
    outlets = {}
    files = {}
    for key, row in inventory.rows.items():
        if row.get("kind") not in ("coffee_machine", "coffee_maker") or key not in doc.get("assets", {}):
            continue
        jets = []
        link = _link(doc["assets"][key])
        buttons = [key + "/power"] if key + "/power" in inventory.dynamic else []
        if buttons:
            tips = [
                s
                for s in link.get("collision", [])
                if s["shape"] == "box" and max(s["size"][:2]) < 0.024 and s["size"][2] > 0.02
            ]
            if len(tips) == 1 and any("nozzle" in p for p in link["parts"]):
                tip = tips[0]
                jets.append((_center(tip) - [0, 0, tip["size"][2] / 2]).tolist())
        elif scene.kind in ("pack", "p21"):
            for g in doc.get("geom", []):
                if (
                    g["owner"] != key
                    or g["link"] != "base"
                    or not re.search(
                        r"(?:^|[ _])(?:spout|nozzle|outlet)(?:$|[ _.])", g["name"], re.IGNORECASE
                    )
                ):
                    continue
                path = "p21/interiors.bin" if g.get("buffer") else "geometry.bin"
                if path not in files:
                    files[path] = scene.read(path, 512 << 20)
                if not 0 < g["n"] <= 100000 or g["offset"] < 0:
                    continue
                points = np.frombuffer(files[path], "<f4", g["n"] * 8, g["offset"]).reshape(-1, 8)[:, :3]
                if not np.isfinite(points).all():
                    continue
                bottom = points[points[:, 2] <= points[:, 2].min() + 0.002]
                mouth = (bottom.max(0) + bottom.min(0)) / 2
                mouth[2] = points[:, 2].min() - 0.001
                jets.append((mouth + link["origin"]).tolist())
        if not jets:
            continue
        inventory.actions[key] = {"kind": "coffee", "buttons": buttons, "virtual": not buttons}
        outlets[key] = {
            "kind": "coffee",
            "control": key,
            "origin": np.mean(jets, axis=0).tolist(),
            "jets": jets,
            "direction": [0, 0, -1],
            "speed": 0.38,
            "capacity": 0.6,
            "moving": True,
            "flow_basis": "estimated",
        }
    return outlets


def plumbing(scene, doc, inventory, raw):
    config = {"gravity": [0, 0, -9.81], "outlets": {}, "flush": {}, "basins": {}}
    config["outlets"].update(coffee_outlets(scene, doc, inventory))
    for key, action in inventory.actions.items():
        if action["kind"] != "valve" or not action["buttons"]:
            continue
        kind = inventory.rows[key]["kind"]
        shower = kind == "shower_control"
        if not shower and kind not in ("tap", "faucet"):
            continue
        for name, asset in doc["assets"].items():
            if shower:
                if asset["kind"] not in ("shower_head", "hand_shower", "showerhead", "handheld_shower"):
                    continue
                origin = np.array(asset["at"], float)
                origin[2] = asset["aabb"][0][2]
                axis = np.array([0.0, 0.0, -1.0])
            elif name == key:
                origin, axis = outlet(asset)
            else:
                continue
            handheld = shower and asset["kind"] == "handheld_shower" and name in inventory.dynamic
            if handheld:
                head = _link(asset)["collision"][-1]
                origin, axis = _face(head, axis)
            jets = [origin.tolist()]
            if shower:
                jets = [
                    (origin + (0.30 if handheld else 1) * np.array([x, y, 0])).tolist()
                    for x in (-0.025, 0, 0.025)
                    for y in (-0.025, 0, 0.025)
                ]
            config["outlets"][name] = {
                "kind": "shower" if shower else "faucet",
                "control": key,
                "moving": handheld,
                "origin": origin.tolist(),
                "jets": jets,
                "direction": axis.tolist(),
                "speed": 2.35 if shower else 1.2,
                "capacity": 9 if shower else 6,
                "flow_basis": "estimated",
            }
    if (
        scene.kind in ("pack", "p21")
        and (config["outlets"] or any(a["kind"] == "flush" for a in inventory.actions.values()))
        and doc.get("geometry_sha256")
    ):
        config.update(
            build(doc, {"objects": inventory.rows}, scene.read("geometry.bin", 512 << 20), raw)
        )
    if config["outlets"]:
        config["vessels"] = vessels(inventory, doc["assets"])
    return config


class Fixtures:
    def __init__(self, inventory, config):
        self.actions = inventory.actions
        self.rows = inventory.rows
        self.active = {k: bool(self.rows[k].get("initial")) for k in self.actions}
        self.config = config
        self.opening = {}
        self.mix = {k: 0.5 for k, a in self.actions.items() if a["kind"] == "valve"}
        self.targets = {
            k: a.get("target") or a.get("suggested")
            for k, a in self.actions.items()
            if a.get("target") or a.get("suggested")
        }
        self.routes = {}
        for key, out in config["outlets"].items():
            if out["kind"] == "shower":
                self.routes.setdefault(out["control"], key)
        self.remaining = {}
        self.travels = {}
        self.latched = set()
        self.drives = {}
        self.water = {
            k: {
                "litres": 0.0,
                "flow_lpm": 0.0,
                "origin": r["origin"],
                "direction": r["direction"],
                "cycles": 0,
                "elapsed": 0.0,
            }
            for k, r in {**config["outlets"], **config["flush"]}.items()
        }

    def configure(self, key, mix, outlet, lamp):
        if outlet is not None:
            if key not in self.routes or self.config["outlets"].get(outlet, {}).get("control") != key:
                raise ValueError("Unknown shower outlet")
            self.routes[key] = outlet
        if lamp is not None:
            if not self.actions[key].get("assignable") or (
                lamp and self.actions.get(lamp, {}).get("kind") != "light"
            ):
                raise ValueError("Unknown light circuit")
            self.targets[key] = lamp
        if key in self.mix:
            self.mix[key] = mix

    def poses(self, d, origins):
        for k, o in self.config["outlets"].items():
            if not o.get("moving") or k not in origins:
                continue
            b = d.body(k)
            R = b.xmat.reshape(3, 3) @ origins[k][0]
            self.water[k].update(
                origin=(b.xpos + R @ (np.array(o["origin"]) - self.rows_origin[k])).tolist(),
                direction=(R @ o["direction"]).tolist(),
                rotation=R.flatten().tolist(),
            )

    def bind(self, m, active):
        self.rows_origin = {
            k: m.body(k).pos.copy()
            for k, o in self.config["outlets"].items()
            if o.get("moving") and k in active
        }
        self.joints = {}
        for key, action in self.actions.items():
            for name in action["buttons"]:
                if name in active:
                    j = m.body(name).jntadr[0]
                    if j >= 0:
                        self.joints[name] = (
                            key,
                            m.jnt_qposadr[j],
                            m.jnt_dofadr[j],
                            m.jnt_range[j, 1],
                            j,
                        )

    def toggle(self, key):
        target = self.targets.get(key)
        self.active[key] = not self.active.get(target, self.active[key])
        if self.actions[key]["kind"] == "coffee":
            self.remaining[key] = 0.12 if self.active[key] else 0
        if isinstance(target, str) and target in self.active:
            self.active[target] = self.active[key]
        if key in self.config["flush"]:
            w = self.water[key]
            if not w["cycles"] or w["elapsed"] >= self.config["flush"][key]["cooldown"]:
                w["cycles"] += 1
                w["elapsed"] = 0.0

    def command(self, key, value, time):
        action = self.actions[key]
        if not action["buttons"]:
            self.toggle(key)
            return
        for name in action["buttons"]:
            if name in self.joints:
                valve = action["kind"] in ("valve", "blind")
                target = value
                if action.get("mixer"):
                    hot = action["buttons"].index(name) == 0
                    fraction = self.mix[key] if hot else 1 - self.mix[key]
                    target *= fraction / max(self.mix[key], 1 - self.mix[key])
                duration = 3.5 if action["kind"] == "blind" else 0.60 if valve else 0.055
                self.drives[name] = (target if valve else 1, time + duration)
                if not valve:
                    break

    def apply(self, m, d):
        for name, (key, q, v, limit, j) in self.joints.items():
            d.qfrc_applied[v] = 0
            if name not in self.drives:
                continue
            value, end = self.drives[name]
            if d.time >= end:
                del self.drives[name]
                continue
            if self.actions[key]["kind"] == "blind":
                speed = np.clip(14 * (value * limit - d.qpos[q]), -0.48, 0.48)
                d.qfrc_applied[v] = np.clip(
                    (speed - d.qvel[v]) * min(30, m.dof_M0[v] * 250)
                    + m.dof_damping[v] * speed
                    + m.dof_frictionloss[v] * np.tanh(100 * speed)
                    + d.qfrc_bias[v],
                    -12,
                    12,
                )
            elif self.actions[key]["kind"] == "valve":
                speed = np.clip(28 * (value * limit - d.qpos[q]), -5.0, 5.0)
                gain = max(0.003, m.dof_M0[v] * 180)
                force = gain * (speed - d.qvel[v]) + m.dof_damping[v] * speed
                force += m.dof_frictionloss[v] * np.tanh(speed * 50) + d.qfrc_bias[v]
                # Apply additional effort only under load, with a bounded torque.
                error = value * limit - d.qpos[q]
                force += np.clip(1.5 * error, -0.45, 0.45) * max(0.0, 1.0 - abs(d.qvel[v]) / 5)
                d.qfrc_applied[v] = np.clip(force, -1.5, 1.5)
            else:
                d.qfrc_applied[v] = min(5.0, max(1.0, m.jnt_stiffness[j] * limit * 1.08))

    def observe(self, d, dt, connections):
        self.opening.clear()
        for name, (key, q, _, limit, _) in self.joints.items():
            travel = min(1.0, max(0.0, float(d.qpos[q]) / max(1e-7, float(limit))))
            if self.actions[key]["kind"] in ("valve", "blind"):
                self.travels[name] = travel
                self.opening[key] = max(self.opening.get(key, 0.0), travel)
                self.active[key] = self.opening[key] >= 0.02
            elif travel > 0.55 and name not in self.latched:
                self.latched.add(name)
                self.toggle(key)
            elif travel < 0.18:
                self.latched.discard(name)
                if self.actions[key]["kind"] == "flush":
                    self.active[key] = False
        for k, w in self.water.items():
            if k in self.config["flush"]:
                r = self.config["flush"][k]
                amount = min(1.0, max(0.0, (r["duration"] - w["elapsed"]) / dt)) if w["cycles"] else 0
                w["elapsed"] += dt
            else:
                r = self.config["outlets"][k]
                key = r["control"]
                action = self.actions[key]
                amount = self.opening.get(key, 0.0)
                if r["kind"] == "coffee":
                    if not connections.power(self.active).get(key, True):
                        self.remaining[key] = 0
                    dose = min(self.remaining.get(key, 0), dt * r["capacity"] / 60)
                    amount = dose * 60 / (dt * r["capacity"])
                    self.remaining[key] = self.remaining.get(key, 0) - dose
                    self.active[key] = self.remaining[key] > 0
                    w["temperature_c"] = 85
                else:
                    if self.routes.get(key, k) != k:
                        amount = 0
                    ratio = self.mix[key]
                    if action.get("mixer"):
                        hot, cold = (self.travels.get(b, 0) for b in action["buttons"])
                        if hot + cold > 0.02:
                            ratio = hot / (hot + cold)
                    w["temperature_c"] = 15 + 40 * ratio
                if amount < 0.02 and r["kind"] != "coffee":
                    amount = 0.0
            w["flow_lpm"] = r["capacity"] * amount
            w["litres"] += dt * w["flow_lpm"] / 60
