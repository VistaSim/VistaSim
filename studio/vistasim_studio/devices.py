"""Runtime-only adaptations for fixtures in the released packs."""

import xml.etree.ElementTree as ET

import numpy as np


def xyz(v):
    return " ".join(map(str, v))


def movable_shower(world, rows, assets):
    """Convert the fixed wand colliders, keeping the original hose endpoint."""
    for key, r in rows.items():
        if r.get("kind") != "handheld_shower" or key not in assets:
            continue
        geoms = [g for g in world.findall("geom") if g.get("name", "").startswith(key + ":")]
        if not geoms:
            continue
        for hose in world.findall("flexcomp"):
            name = hose.get("name")
            ends = rows.get(name, {}).get("terminals", {})
            pin = hose.find("pin")
            if pin is None or hose.get("type") != "direct":
                continue
            ids = pin.get("id", "").split()
            end = next((i for i in ids if ends.get(i) == key), None)
            if end is None:
                continue
            ids.remove(end)
            if ids:
                pin.set("id", " ".join(ids))
            else:
                hose.remove(pin)
            pos = np.array(assets[key]["links"]["base"]["origin"])
            body = ET.SubElement(world, "body", name=key, pos=xyz(pos), gravcomp="1")
            ET.SubElement(body, "freejoint", name=key + "/pose")
            for geom in geoms:
                world.remove(geom)
                geom.set("pos", xyz(np.fromstring(geom.get("pos"), sep=" ") - pos))
                geom.set("contype", "2")
                geom.set("conaffinity", "7")
                geom.set("mass", str(0.22 / len(geoms)))
                body.append(geom)
            # The flex vertex is the anchor, so a zero local anchor preserves
            # the authored offset from the wand and does not stretch the hose.
            return (
                key,
                name,
                ET.Element(
                    "connect", body1=name + "_" + end, body2=key, anchor="0 0 0", solref=".006 1"
                ),
            )


def devices(inv, assets):
    rows, actions = inv.rows, inv.actions
    inv.sources = {}
    lamps = [k for k, a in actions.items() if a["kind"] == "light"]
    cables = {}
    for name, row in rows.items():
        ends = list(row.get("terminals", {}).values())
        if not ends:
            ends = (assets.get(name, {}).get("interaction") or {}).get("end_bindings") or []
            if not isinstance(ends, list):
                continue
        if len(ends) == 2 and all(isinstance(k, str) for k in ends):
            for a, b in (ends, ends[::-1]):
                if rows.get(a, {}).get("power", {}).get("type") == "plug" and b in rows:
                    cables[a] = b
    for k, r in rows.items():
        kind = r.get("kind")
        body = r.get("body")
        power = r.get("power", {})
        source = r.get("powered_by")
        if isinstance(source, str) and source in rows:
            inv.sources[k] = source
        if body in inv.guides:
            actions[k] = {"kind": "plug", "buttons": [], "body": body, "outlet": power.get("outlet")}
            inv.link(body, inv.guides[body][0])
            device = power.get("device") or cables.get(k)
            if isinstance(device, str) and device in rows and device != k:
                inv.sources.setdefault(device, k)
                actions[k]["device"] = device
        if (
            kind in ("hem", "blind_hem")
            and body in inv.dynamic
            and r.get("joint", {}).get("axis", [0, 0, 0])[2] < -0.95
        ):
            cloth = k.removesuffix("_hem") + "_cloth"
            if rows.get(cloth, {}).get("kind") == "folded_fabric":
                actions[k] = {"kind": "blind", "buttons": [body]}
                if rows[cloth]["model"] == "static" and cloth in assets:
                    actions[k].update(
                        cloth=cloth, bounds=assets[cloth]["aabb"], travel=r["joint"]["limit"]
                    )
        if k not in actions:
            continue
        a = actions[k]
        if a["kind"] == "switch":
            if r.get("target") in actions and r["target"] != k:
                a["target"] = r["target"]
            elif kind in ("wall_switch", "light_switch", "switch_plate", "switch") and lamps:
                a["assignable"] = True
                if len(lamps) == 1:
                    a["suggested"] = lamps[0]
        if a["kind"] == "valve" and a["buttons"]:
            a["mixer"] = len(a["buttons"]) == 2
            if kind == "shower_control":
                a["shower"] = True


def vessels(inv, assets):
    """Approximate open drinking vessels with a local cylindrical interior."""
    out = {}
    for key, row in inv.rows.items():
        if row.get("kind") not in (
            "cup",
            "mug",
            "drinking_glass",
            "teacup",
            "plastic_cup",
            "bowl",
            "glass",
            "wineglass",
            "wine_glass",
            "beer_glass",
            "mixing bowl",
        ):
            continue
        a = assets.get(key, {})
        if "aabb" not in a or "base" not in a.get("links", {}):
            continue
        lo, hi = np.asarray(a["aabb"])
        span = hi - lo
        if not (0.027 < min(span[:2]) < 0.4 and 0.02 < span[2] < 0.4 and max(span[:2]) < 0.5):
            continue
        center = (hi + lo) / 2
        radius = 0.43 * min(span[:2])
        for s in a["links"]["base"].get("collision", []):
            if (
                s["shape"] == "cylinder"
                and s["size"][0] > 0.6 * radius
                and s["at"][2] < lo[2] + 0.25 * span[2]
            ):
                center[:2] = s["at"][:2]
                radius = min(radius, s["size"][0] * 0.95)
                break
        center[2] = hi[2] - 0.002
        out[key] = {
            "rim": center.tolist(),
            "origin": a["links"]["base"]["origin"],
            "radius": float(radius),
            "height": float(span[2] * 0.87),
            "body": row.get("body") or key,
        }
    return out


class Connections:
    """Keep an extracted plug aligned during guided operation. Manual drags
    release the guide and must bring the pins back to the same socket."""

    def __init__(self, inv):
        self.inv = inv
        self.plugs = {k: a["body"] for k, a in inv.actions.items() if a["kind"] == "plug"}
        self.targets = {}
        self.connected = dict.fromkeys(self.plugs, True)
        self.feed = {**inv.sources, **{k: inv.actions[k]["outlet"] for k in self.plugs}}
        self.away = set()

    def command(self, sim, k, insert):
        body = self.plugs[k]
        sim.wake({body})
        if body not in sim.couplings:
            raise ValueError("Missing plug latch")
        _eq, _q, stop = sim.couplings[body]
        if body in sim.detached and not self.align(sim, body, assisted=True):
            raise ValueError("Move the plug back to its original socket and align the pins first")
        self.targets[body] = 0 if insert else stop + 0.006
        self.away.discard(body)

    def align(self, sim, body, assisted=False):
        m, d = sim.model, sim.data
        eq, q, stop = sim.couplings[body]
        guide = m.body(self.inv.guides[body][0])
        joint = guide.jntadr[0]
        end = d.body(body)
        delta = end.xpos - d.body(guide.id).xpos
        axial = delta @ d.xaxis[joint]
        depth = d.qpos[q] + axial
        radial = np.linalg.norm(delta - axial * d.xaxis[joint])
        if radial > (0.012 if assisted else 0.004) or not -0.003 <= depth <= stop + (
            0.025 if assisted else 0.003
        ):
            return False
        if abs(end.xquat @ d.body(guide.id).xquat) < 0.995 or np.linalg.norm(end.cvel[3:]) > 1:
            return False
        d.qpos[q] = max(0, depth)
        d.eq_active[eq] = 1
        sim.detached.discard(body)
        return True

    def drive(self, sim):
        m, d = sim.model, sim.data
        for body, target in self.targets.items():
            joint = sim.mechanisms[body]
            v = m.jnt_dofadr[joint]
            error = target - d.qpos[m.jnt_qposadr[joint]]
            d.qfrc_applied[v] = np.clip(
                430 * error - 6 * d.qvel[v] + 0.45 * np.tanh(1000 * error), -4, 4
            )

    def observe(self, sim, drag):
        d = sim.data
        for k, body in self.plugs.items():
            if body not in sim.couplings:
                continue
            eq, q, stop = sim.couplings[body]
            if drag and drag["key"] == body and self.targets.pop(body, None) is not None:
                d.qfrc_applied[sim.model.jnt_dofadr[sim.mechanisms[body]]] = 0

            if not d.eq_active[eq] and body in sim.detached:
                delta = d.body(body).xpos - d.body(self.inv.guides[body][0]).xpos
                if np.linalg.norm(delta) > 0.006:
                    self.away.add(body)
                if body in self.away and self.align(sim, body):
                    self.away.discard(body)
                    self.targets[body] = 0
            self.connected[k] = bool(d.eq_active[eq] and d.qpos[q] < stop * 0.75)

    def power(self, active):
        def powered(key):
            seen = set()
            while key in self.feed:
                if key in seen or not self.connected.get(key, True):
                    return False
                seen.add(key)
                key = self.feed[key]
                if (
                    key in self.inv.actions
                    and self.inv.actions[key]["kind"] == "switch"
                    and not active[key]
                ):
                    return False
            return True

        return {k: powered(k) for k in self.feed}
