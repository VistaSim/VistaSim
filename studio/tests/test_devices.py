"""Real scene checks. Set VISTASIM_INTERACTION_DATA to the dataset root."""

import os
import unittest

import numpy as np

from vistasim_studio.catalog import catalog
from vistasim_studio.physics import Session


@unittest.skipUnless(os.getenv("VISTASIM_INTERACTION_DATA"), "Requires the VistaSim scene packs")
class DeviceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.scenes = catalog(os.environ["VISTASIM_INTERACTION_DATA"])

    def load(self, n):
        key = f"scene_{n:06d}"
        if key not in self.scenes:
            self.skipTest(key)
        self.sim = Session(self.scenes[key])
        return self.sim

    def run_steps(self, command, steps=22):
        self.sim.tick(command)
        for _ in range(steps):
            frame = self.sim.tick({})
        self.assertFalse(self.sim.data.warning.number.any())
        return frame

    def test_coffee_power_and_reseat(self):
        s = self.load(18)
        maker = "coffee_maker"
        f = self.run_steps({"fixture": maker})
        self.assertGreater(f["water"][maker]["litres"], 0)
        f = self.run_steps({"fixture": "coffee_plug", "value": 0})
        self.assertFalse(f["powered"][maker])
        self.assertFalse(f["switches"][maker])
        self.assertEqual(f["water"][maker]["flow_lpm"], 0)
        off = f["water"][maker]["litres"]
        unplugged = np.array(f["objects"]["coffee_plug/travel"][:3])
        f = self.run_steps({"fixture": maker})
        self.assertEqual(f["water"][maker]["litres"], off)
        f = self.run_steps({"fixture": "coffee_plug", "value": 1})
        self.assertTrue(f["powered"][maker])
        self.assertGreater(np.linalg.norm(f["objects"]["coffee_plug/travel"][:3] - unplugged), 0.018)
        self.assertFalse(f["switches"][maker])
        f = self.run_steps({"fixture": maker})
        self.assertGreater(f["water"][maker]["litres"], off)
        s.reset()
        self.assertEqual(s.frame()["water"][maker]["litres"], 0)

    def test_lift_and_tilt(self):
        s = self.load(18)
        key = "coffee_cup"
        self.assertIn(key, s.plumbing["vessels"])
        s.activate(key)
        p = np.array(s.frame()["objects"][key][:3])
        for j in range(1, 75):
            # Slide off the tray, lift clear, then tilt past horizontal.
            target = p + [0, -0.32 * min(1, j / 24), 0.17 * np.clip((j - 24) / 20, 0, 1)]
            f = s.tick(
                {
                    "drag": {
                        "key": key,
                        "target": target,
                        "tilt": [0, 1.85 * np.clip((j - 44) / 16, 0, 1), 0],
                    }
                }
            )
        self.assertGreater(f["objects"][key][2] - p[2], 0.10)
        self.assertLess(s.data.body(key).xmat[8], 0)
        self.assertFalse(s.data.warning.number.any())

    def test_mix_routing_and_hose(self):
        s = self.load(2)
        bar, wand = "shower_bar", "spray_wand"
        f = self.run_steps({"fixture": bar, "mix": 1, "outlet": wand})
        self.assertEqual(f["water"]["rain_head"]["flow_lpm"], 0)
        self.assertGreater(f["water"][wand]["temperature_c"], 54)
        self.assertGreater(f["water"][wand]["flow_lpm"], 8)
        origin = np.array(f["water"][wand]["origin"])
        s.activate(wand)
        p = s.data.body(wand).xpos.copy()
        for _ in range(12):
            f = s.tick({"drag": {"key": wand, "target": p + [0, 0.08, 0]}})
        self.assertGreater(np.linalg.norm(f["water"][wand]["origin"] - origin), 0.03)
        self.assertIn("spray_hose", f["flex"])
        f = self.run_steps({"fixture": bar, "mix": 0, "outlet": "rain_head"})
        self.assertEqual(f["water"][wand]["flow_lpm"], 0)
        self.assertLess(f["water"]["rain_head"]["temperature_c"], 16)
        with self.assertRaises(ValueError):
            s.tick({"fixture": bar, "outlet": "basin_tap"})

    def test_wall_switch(self):
        self.load(7)
        for on in [True, False]:
            f = self.run_steps({"fixture": "switch_a"}, 8)
            self.assertEqual(f["switches"]["floor_lamp"], on)
        s = self.load(70)
        s.tick({"fixture": "hall_switch", "lamp": "hall_bulbs", "configure": True})
        before = s.frame()["switches"]["hall_bulbs"]
        f = self.run_steps({"fixture": "hall_switch"}, 8)
        self.assertNotEqual(before, f["switches"]["hall_bulbs"])
        s.reset()
        self.assertNotIn("hall_switch", s.frame()["targets"])

    def test_blinds(self):
        for n, key in [(13, "roman_a_hem"), (58, "roman_blind_north_hem")]:
            with self.subTest(scene=n):
                self.load(n)
                f = self.run_steps({"fixture": key, "value": 1}, 111)
                self.assertGreater(f["opening"][key], 0.95)
                if n == 58:
                    self.assertIn("roman_blind_north_cloth_panel_11/travel", f["objects"])
                f = self.run_steps({"fixture": key, "value": 0}, 111)
                self.assertLess(f["opening"][key], 0.05)

    def test_virtual_brew_uses_power_lead(self):
        sim = self.load(8)
        self.assertTrue(sim.inventory.actions["pod"]["virtual"])
        self.assertEqual(sim.connections.feed["pod"], "pod_plug")
        f = self.run_steps({"fixture": "pod"}, 5)
        self.assertGreater(f["water"]["pod"]["flow_lpm"], 0)
        f = self.run_steps({"fixture": "pod_plug", "value": 0})
        self.assertEqual(f["water"]["pod"]["flow_lpm"], 0)
        self.assertFalse(f["powered"]["pod"])

    def test_switched_outlet(self):
        sim = self.load(53)
        self.assertFalse(sim.frame()["powered"]["pod_machine"])
        f = self.run_steps({"fixture": "coffee_outlet"}, 8)
        self.assertTrue(f["powered"]["pod_machine"])
        f = self.run_steps({"fixture": "pod_machine"}, 5)
        self.assertGreater(f["water"]["pod_machine"]["flow_lpm"], 0)
        f = self.run_steps({"fixture": "coffee_outlet"}, 8)
        self.assertEqual(f["water"]["pod_machine"]["flow_lpm"], 0)
