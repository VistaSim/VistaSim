"""Regressions for articulated visuals, deformable material points and water."""

import json
import os
import unittest
from types import SimpleNamespace

import numpy as np

from vistasim_studio.catalog import catalog
from vistasim_studio.physics import Session, read_world


def example():
    xml = b"""<mujoco><worldbody>
      <geom type="plane" size="3 3 .01"/>
      <body name="tap/control" pos="1 0 .9" gravcomp="1">
        <joint name="tap/control" axis="0 0 1" type="hinge" range="0 1" damping=".02" armature=".0002"/>
        <geom type="box" pos=".05 0 0" size=".05 .01 .01" mass=".05"/>
      </body>
      <body name="toggle/button" pos="1 .2 .9" gravcomp="1">
        <joint name="toggle/button" axis="1 0 0" type="slide" range="0 .0035" stiffness="520" damping="3"/>
        <geom type="box" size=".01 .01 .01" mass=".01"/>
      </body>
      <body name="door/travel" pos="2 0 1">
        <joint name="door/travel" axis="0 0 1" type="hinge" range="0 1" damping=".02"/>
        <geom type="box" pos=".15 0 0" size=".15 .01 .2" mass="1"/>
      </body>
      <flexcomp name="mat" dim="2" type="grid" count="4 4 1" spacing=".04 .04 .04"
                pos="1 .4 .1" radius=".004" mass=".06">
        <contact contype="4" conaffinity="7"/><edge equality="true"/><pin id="0 3"/>
      </flexcomp>
    </worldbody></mujoco>"""
    rows = {
        "mat": {"flex": "mat", "model": "cloth", "kind": "towel"},
        "door": {"body": "door/travel", "model": "articulated"},
        "tap": {
            "kind": "faucet",
            "function": "valve",
            "buttons": [{"name": "tap/control", "origin": [1, 0, 0.9], "part": "lever"}],
        },
        "toggle": {
            "function": "switch",
            "target": "light",
            "buttons": [{"name": "toggle/button", "origin": [1, 0.2, 0.9], "part": "button"}],
        },
        "light": {"function": "light"},
    }
    doc = {
        "assets": {
            "door": {"links": {"base": {"origin": [2.15, 0, 1]}}},
            "tap": {
                "at": [1, 0, 1],
                "links": {"base": {"origin": [1, 0, 1], "parts": [], "collision": []}},
            },
        }
    }
    return Session(SimpleNamespace(kind="p21", inputs=lambda: (xml, rows, doc, {})))


class InteractionTests(unittest.TestCase):
    def test_inline_flex_only(self):
        for attrs in ('type="mesh"', 'type="grid" count="9000 9 9"', 'type="direct" file="x"'):
            with self.assertRaises(ValueError):
                read_world(
                    f'<mujoco><worldbody><flexcomp name="f" {attrs}/></worldbody></mujoco>'.encode()
                )

    def test_hinge_uses_visual_origin(self):
        sim = example()
        for _ in range(5):
            result = sim.tick(
                {"drag": {"key": "door/travel", "local": [0.13, 0, 0], "target": [2.25, 0.12, 1]}}
            )
        x, y, _ = result["objects"]["door/travel"][:3]
        self.assertGreater(y, 0.005)
        self.assertAlmostEqual(np.hypot(x - 2, y), 0.15, places=5)

    def test_pull_pin_recompile_and_reset(self):
        sim = example()
        sim.activate("mat")
        rest = sim.deform.points("mat").copy()
        cmd = {
            "drag": {
                "key": "mat",
                "point": rest[15],
                "target": rest[15] + [0, 0, 0.07],
                "material": [[15, 1.0]],
            }
        }
        for _ in range(4):
            sim.tick(cmd)
        moved = sim.deform.points("mat").copy()
        np.testing.assert_allclose(moved[[0, 3]], rest[[0, 3]])
        self.assertGreater(moved[15, 2] - rest[15, 2], 0.01)
        sim.activate("tap/control")
        sim.place([0, 0, 0])
        np.testing.assert_allclose(sim.deform.points("mat"), moved, atol=1e-8)
        sim.tick({"move": [0.002, 0, 0]})
        self.assertFalse(sim.data.warning.number.any())
        sim.reset()
        self.assertFalse(sim.frame()["flex"])
        self.assertFalse(sim.robot)

    def test_valve_is_measured_and_switch_debounced(self):
        sim = example()
        sim.tick({"fixture": "tap", "value": 1})
        for _ in range(20):
            opened = sim.tick({})
        self.assertGreater(opened["water"]["tap"]["flow_lpm"], 5.8)
        sim.tick({"fixture": "tap", "value": 0})
        for _ in range(20):
            closed = sim.tick({})
        self.assertEqual(closed["water"]["tap"]["flow_lpm"], 0.0)
        self.assertGreater(closed["water"]["tap"]["litres"], opened["water"]["tap"]["litres"])
        for on in (True, False):
            sim.tick({"fixture": "toggle"})
            for _ in range(8):
                frame = sim.tick({})
            self.assertEqual(frame["switches"]["light"], on)
            self.assertEqual(frame["water"]["tap"]["litres"], closed["water"]["tap"]["litres"])
        sim.reset()
        self.assertEqual(sim.frame()["water"]["tap"]["litres"], 0.0)
        with self.assertRaises(ValueError):
            sim.tick({"fixture": "tap", "value": float("nan")})


@unittest.skipUnless(os.getenv("VISTASIM_INTERACTION_DATA"), "Optional full interaction sweep")
class DatasetTests(unittest.TestCase):
    def test_all_materials_and_valves(self):
        for key, scene in catalog(os.environ["VISTASIM_INTERACTION_DATA"]).items():
            if scene.kind == "demo":
                continue
            with self.subTest(scene=key):
                sim = Session(scene)
                for name, action in sim.inventory.actions.items():
                    if action["kind"] not in ("valve", "flush") or not action["buttons"]:
                        continue
                    sim.reset()
                    for value in [1, 0] if action["kind"] == "valve" else [1]:
                        sim.tick({"fixture": name, "value": value})
                        for _ in range(21):
                            f = sim.tick({})
                        self.assertEqual(
                            any(w["flow_lpm"] > 0 for w in f["water"].values()), bool(value), name
                        )
                for name in sim.inventory.flex:
                    sim.reset()
                    sim.activate(name)
                    ids = sim.model.flex_vertbodyid[sim.deform.slices[name]]
                    points = sim.deform.points(name)[ids > 0]
                    p = points[len(points) // 2]
                    f = sim.tick({"drag": {"key": name, "point": p, "target": p + [0.02, 0, 0.04]}})
                    self.assertIn(name, f["flex"])
                    json.dumps(f, allow_nan=False)
                    self.assertFalse(sim.data.warning.number.any(), name)
