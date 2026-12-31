"""Unitree G1 runtime adapted from SimEngine Studio."""

import hashlib
import json
import xml.etree.ElementTree as E
from collections import defaultdict
from pathlib import Path

import numpy as np
from scipy.spatial.transform import Rotation

from .arm import add_mass, from_origin, quat, vec

MODEL = "g1brainco"
PATH = Path(__file__).parent / "robots" / MODEL
CONFIG = json.loads((PATH / "mount.json").read_bytes())


def add_unitree(root, world):
    """Use the shipped link frames, inertias and contact profiles."""
    cfg = CONFIG
    model = (PATH / "model.urdf").read_bytes()
    if cfg["version"] != 1 or hashlib.sha256(model).hexdigest() != cfg["urdf_sha256"]:
        raise ValueError("URDF and contact profile mismatch")
    robot = E.fromstring(model)
    links = {l.get("name"): l for l in robot.findall("link")}
    children = defaultdict(list)
    limits = {}
    nodes = []
    assets = E.SubElement(root, "asset")
    for j in robot.findall("joint"):
        children[j.find("parent").get("link")].append(j)

    def add(name, parent, joint=None):
        attrs = None
        if joint is None:
            p, q = [0.0, 0.0, cfg["root_z"]], np.eye(3)
        else:
            p, q = from_origin(joint)
            if joint.get("type") != "fixed":
                j = joint.get("name")
                kind = joint.get("type")
                axis = np.fromstring(joint.find("axis").get("xyz"), sep=" ")
                lim = joint.find("limit")
                lo, hi = (
                    (-1e6, 1e6)
                    if kind == "continuous"
                    else (float(lim.get("lower")), float(lim.get("upper")))
                )
                if lo == hi:
                    # Some BrainCo fingertip links are declared as revolutes with zero travel.
                    q = q @ Rotation.from_rotvec(axis * lo).as_matrix()
                else:
                    speed = float(lim.get("velocity", "0")) if lim is not None else 0
                    if speed <= 0:
                        speed = 15 if kind == "continuous" else 1.0
                    limits[j] = (lo, hi, speed)
                    attrs = {
                        "name": j,
                        "type": "slide" if kind == "prismatic" else "hinge",
                        "axis": vec(axis),
                        "armature": "0.08",
                    }
                    if kind != "continuous":
                        attrs.update(range=vec([lo, hi]), limited="true")
        body = E.SubElement(parent, "body", name="rb/" + name, pos=vec(p), quat=vec(quat(q)))
        nodes.append(name)
        if joint is None:
            for axis, label in zip(np.eye(3), ("x", "y", "yaw")):
                E.SubElement(
                    body,
                    "joint",
                    name=label,
                    axis=vec(axis),
                    type="hinge" if label == "yaw" else "slide",
                    armature="10",
                )
            E.SubElement(body, "joint", name="terrain_z", axis="0 0 1", type="slide", armature="10")
            limits["terrain_z"] = (-0.24, 0.06, 0.35)
        elif attrs:
            E.SubElement(body, "joint", **attrs)
        link = links[name]
        i = link.find("inertial")
        if i is not None:
            com, rot = from_origin(i)
            inertia = i.find("inertia")
            tensor = np.array(
                [[float(inertia.get("i" + "".join(sorted((a, b))))) for b in "xyz"] for a in "xyz"]
            )
            add_mass(body, float(i.find("mass").get("value")), com, rot @ tensor @ rot.T)
        elif attrs:
            raise ValueError(f"Missing inertial on {name}")

        def shape(typ, **kw):
            suffix = len(body.findall("geom"))
            label = "rb/" + name + (":" + str(suffix) if suffix else "")
            E.SubElement(
                body,
                "geom",
                type=typ,
                name=label,
                contype="2",
                conaffinity="5",
                condim="3",
                friction=".62 .004 .0001",
                solref=".005 1",
                solimp=".96 .995 .001",
                rgba=".2 .55 .64 1",
                **kw,
            )

        for item in link.findall("collision"):
            obj = item.find("geometry")[0]
            if obj.tag == "mesh":
                continue
            if obj.tag == "box":
                size = np.fromstring(obj.get("size"), sep=" ") / 2
            elif obj.tag == "cylinder":
                size = [float(obj.get("radius")), float(obj.get("length")) / 2]
            elif obj.tag == "sphere":
                size = [float(obj.get("radius"))]
            else:
                raise ValueError("Unknown URDF collision primitive")
            at, rot = from_origin(item)
            shape(obj.tag, pos=vec(at), quat=vec(quat(rot)), size=vec(size))
        for index, mesh in enumerate(cfg["contacts"].get(name, [])):
            slot = f"contact_{name}_{index}"
            E.SubElement(assets, "mesh", name=slot, vertex=vec(np.asarray(mesh["vertices"]).ravel()))
            shape("mesh", mesh=slot)
        for label, camera in cfg["cameras"].items():
            if camera["link"] != name:
                continue
            forward = np.asarray(camera["look"], float)
            forward /= np.linalg.norm(forward)
            right = np.cross(forward, camera["up"])
            right /= np.linalg.norm(right)
            basis = np.column_stack([right, np.cross(forward, right), forward])
            E.SubElement(
                body,
                "site",
                name="eye_" + label,
                pos=vec(camera["at"]),
                quat=vec(quat(basis)),
                size=".001",
            )
            if label.endswith("_wrist"):
                E.SubElement(
                    body, "site", name="ee_" + label.split("_")[0], pos=vec(camera["reach"]), size=".002"
                )
        for child in children[name]:
            add(child.find("child").get("link"), body, child)

    add(json.loads((PATH / "rig.json").read_bytes())["root"], world)
    if len(nodes) != len(links):
        raise ValueError("Disconnected robot")
    return limits, nodes
