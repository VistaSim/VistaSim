import json
import threading
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from zipfile import ZipFile

import numpy as np

from vistasim_studio.catalog import catalog
from vistasim_studio.demo import pick_and_place
from vistasim_studio.physics import Session, read_world
from vistasim_studio.server import Server


class SimulationTests(unittest.TestCase):
    def setUp(self):
        self.sim = Session(catalog()["demo"])

    def test_contact_pick_and_release(self):
        for side, key, sign in (("right", "amber", 1), ("left", "chalk", -1)):
            with self.subTest(side=side):
                sim = self.sim
                sim.reset()
                initial = sim.frame()
                _, y, z = initial["objects"][key][:3]
                peak = z
                supports = set()
                for cmd in pick_and_place(side):
                    frame = sim.tick(cmd)
                    self.assertFalse(frame["controls"]["body"]["blocked"])
                    supports.add(frame["controls"]["body"]["support"])
                    height = frame["objects"][key][2]
                    peak = max(height, peak)
                    if height > z + 0.05:
                        self.assertIn(key, frame["held"])
                        self.assertIn(key, frame["controls"][side]["contacts"])
                self.assertEqual(supports, {"left", "right", "both"})
                self.assertFalse(frame["controls"]["body"]["walking"])
                self.assertGreater(peak, z + 0.075)
                self.assertGreater(sign * (frame["objects"][key][1] - y), 0.09)
                self.assertAlmostEqual(frame["objects"][key][2], z, delta=0.002)
                self.assertFalse(frame["held"])
                self.assertEqual(sim.model.neq, 0)
                np.testing.assert_allclose(frame["q"], initial["q"], atol=1e-9)

    def test_workbench_contact(self):
        sim = self.sim
        frame = sim.frame()
        self.assertEqual(frame["model"], "g1brainco")
        self.assertIn("pelvis", frame["robot"])
        self.assertFalse(frame["held"])
        self.assertEqual(frame["controls"]["body"]["support"], "both")
        self.assertEqual(sim.data.ncon, 8)
        for pair in sim.data.contact.geom:
            names = [sim.model.geom(i).name for i in pair]
            self.assertIn("floor", names)
            self.assertTrue(any("ankle_roll_link" in name for name in names))
        start = frame["objects"]["amber"][0]
        # Approach and physically nudge the block with the right hand.
        for _ in range(10):
            sim.tick({"move": [0, -0.01, 0]})
        # Leave space above the table for the pelvis dip during a step.
        for _ in range(10):
            sim.tick({"move": [0, 0, -0.01]})
        for _ in range(19):
            moved = sim.tick({"base": [0.007, 0, 0]})
        self.assertFalse(moved["controls"]["body"]["blocked"])
        self.assertGreater(moved["objects"]["amber"][0], start + 0.04)
        self.assertEqual(sim.model.neq, 0)
        sim.home()
        self.assertEqual(sim.frame()["objects"], moved["objects"])
        self.assertEqual(sim.frame()["robot"], frame["robot"])
        self.assertEqual(sim.frame()["time"], moved["time"])

    def test_object_and_reset(self):
        sim = self.sim
        initial = sim.frame()
        for _ in range(12):
            frame = sim.tick({"drag": {"key": "sea", "target": [0.68, 0.02, 1]}})
        self.assertGreater(frame["objects"]["sea"][2], 0.96)
        sim.reset()
        self.assertEqual(sim.frame(), initial)

    def test_wrist_and_hand_feedback(self):
        sim = self.sim
        initial = sim.frame()
        controls = initial["controls"]
        self.assertEqual(set(initial["camera"]), {"head", "left_wrist", "right_wrist"})
        for pose in initial["camera"].values():
            self.assertAlmostEqual(np.linalg.norm(pose[3:]), 1)
        for side, other in (("left", "right"), ("right", "left")):
            sim.home()
            self.assertEqual(controls[side]["closure"], 0)
            target = [0.32, -0.14, 0.28]
            frame = sim.tick({"side": side, "wrist": target, "grip": 0.25})
            self.assertEqual(frame["controls"][side]["wrist"], target)
            self.assertAlmostEqual(frame["controls"][side]["closure"], 0.75)
            self.assertEqual(controls[other], frame["controls"][other])
            self.assertNotEqual(frame["camera"][side + "_wrist"], initial["camera"][side + "_wrist"])
            for key, value in zip(("roll", "pitch", "yaw"), target):
                self.assertEqual(sim.data.joint(f"{side}_wrist_{key}_joint").qpos[0], value)
            fingers = sim.hands[side]
            self.assertEqual(len(fingers), 11)
            self.assertTrue(np.all(sim.data.qpos[fingers] > 0))
            self.assertEqual(sim.tick({"side": side, "grip": 0})["controls"][side]["closure"], 1)
            sim.tick({"side": side, "grip": 1})
            np.testing.assert_allclose(sim.data.qpos[fingers], 0)

    def test_finger_isolation_and_whole_hand(self):
        sim = self.sim
        for side, other in (("left", "right"), ("right", "left")):
            sim.home()
            for digit in ("thumb", "index", "middle", "ring", "pinky"):
                before = sim.data.qpos.copy()
                frame = sim.tick({"side": side, "fingers": {digit: 0.8}})
                actual = frame["controls"][side]["fingers"]
                self.assertAlmostEqual(actual[digit], 0.8)
                self.assertEqual(frame["controls"][other]["closure"], 0)
                changed = [sim.model.joint(i).name for i in sim.drive if sim.data.qpos[i] != before[i]]
                self.assertEqual(len(changed), 3 if digit == "thumb" else 2)
                self.assertTrue(all(name.startswith(f"{side}_{digit}_") for name in changed))
            self.assertAlmostEqual(frame["controls"][side]["closure"], 0.8)
            released = sim.tick({"side": side, "grip": 1})
            self.assertFalse(any(released["controls"][side]["fingers"].values()))

    def test_limits_and_relative_joints(self):
        sim = self.sim
        initial = sim.frame()
        limits = initial["controls"]["limits"]
        frame = sim.tick({"wrist": [3, -2, 2], "lean": 1})
        roll, pitch, yaw = limits["right"]
        self.assertEqual(frame["controls"]["right"]["wrist"], [roll[1], pitch[0], yaw[1]])
        self.assertEqual(frame["controls"]["body"]["lean"], limits["lean"][1])
        self.assertNotEqual(frame["camera"]["head"], initial["camera"]["head"])
        roll_joint = sim.model.joint("right_wrist_roll_joint").id
        frame = sim.tick({"joint": roll_joint, "angle": -0.03})
        self.assertAlmostEqual(frame["controls"]["right"]["wrist"][0], roll[1] - 0.03)
        sim.home()
        self.assertEqual(sim.frame()["controls"], initial["controls"])

    def test_placement_and_local_axes(self):
        sim = self.sim
        sim.place([0.05, -0.04, np.pi / 2])
        sim.clearance([0.56, -0.235, 0.805])
        initial = sim.frame()
        for side in ("left", "right"):
            frame = sim.tick({"side": side, "move": [0.006, 0, 0]})
            self.assertGreater(frame["tips"][side][1], initial["tips"][side][1] + 0.002)
        frame = sim.tick({"base": [0.01, 0, 0]})
        self.assertAlmostEqual(frame["q"][1], initial["q"][1] + 0.01)
        sim.home()
        self.assertEqual(sim.frame()["q"], initial["q"])
        sim.place(None)
        self.assertNotIn("controls", sim.frame())
        with self.assertRaises(ValueError):
            sim.home()
        with self.assertRaises(ValueError):
            sim.place([0, 0, 0], "unsupported")
        self.assertNotIn("model", sim.frame())

    def test_rejected_commands(self):
        for cmd in [
            {"move": [0, 0, 9]},
            {"side": "other", "grip": 1},
            {"wrist": [0, 0]},
            {"base": [0.01, 0, 0], "wrist": [0, float("nan"), 0]},
            {"lean": float("inf")},
            {"grip": 2},
            {"fingers": {"index": -0.2}},
            {"fingers": {"thumb": 1.1}},
            {"fingers": {"middle": float("nan")}},
            {"fingers": {"wrong": 0.4}},
            {"fingers": [0.6]},
            {"fingers": {"ring": 0.4}, "grip": 0},
            {"base": [float("nan"), 0, 0]},
            {"joint": -1, "angle": 0.01},
            {"drag": {"key": "floor", "target": [0, 0, 0]}},
        ]:
            with self.assertRaises(ValueError):
                self.sim.tick(cmd)
        self.assertEqual(self.sim.tick({})["q"][0], 0)

    def test_xml_guard(self):
        for raw in [b'<include file="a.xml"/>', b"<asset/>", b"<extension/>", b"<plugin/>"]:
            with self.assertRaises(ValueError):
                read_world(b"<mujoco><worldbody/>" + raw + b"</mujoco>")


class SceneContactTests(unittest.TestCase):
    def placed(self, xml, assets=None):
        doc = {"assets": assets or {}}
        sim = Session(SimpleNamespace(kind="p21", inputs=lambda: (xml, {}, doc, {})))
        sim.place([0, 0, 0])
        return sim

    def test_unsafe_placement_is_refused(self):
        sim = self.placed(b"""<mujoco><worldbody>
          <geom type="plane" size="4 4 .01"/>
          <geom type="box" pos="0 0 .8" size="3 3 .8"/>
        </worldbody></mujoco>""")
        sim.clearance([0.4, 0, 0.8])
        self.assertFalse(sim.robot)
        self.assertTrue(sim.frame()["overlap"])

    def test_placement_on_raised_room_floor(self):
        xml = b"""<mujoco><worldbody>
          <geom name="main:0" type="box" pos="4 0 -.05" size="3 3 .05"/>
          <geom name="lounge:0" type="box" pos="0 0 .065" size="1 1 .05"/>
        </worldbody></mujoco>"""
        labels = {name: {"kind": "floor"} for name in ("main", "lounge")}
        sim = Session(SimpleNamespace(kind="p21", inputs=lambda: (xml, labels, {}, {})))
        sim.place([0, 0, 0])
        sim.clearance([0.4, 0, 0.8])
        self.assertAlmostEqual(sim.gait.floor_z, 0.115)
        self.assertEqual(sim.frame()["controls"]["body"]["support"], "both")

    def test_arm_stops_and_retracts_from_backrest(self):
        xml = b"""<mujoco><worldbody>
          <geom name="floor" type="plane" size="4 4 .01"/>
          <geom name="chair:9" type="box" pos=".395 0 .72" size=".14 .38 .11"/>
        </worldbody></mujoco>"""
        for side in ("left", "right"):
            with self.subTest(side=side):
                sim = self.placed(xml)
                for _ in range(16):
                    frame = sim.tick({"side": side, "move": [0, 0, -0.012]})
                    self.assertGreater(min(sim.data.contact.dist), -0.0013)
                self.assertEqual(frame["limited"], {side: "chair"})
                self.assertEqual(frame["touch"], {side: "chair"})
                self.assertFalse(frame["held"])
                stopped = frame["tips"][side][2]
                for _ in range(5):
                    frame = sim.tick({"side": side, "move": [0, 0, 0.012]})
                self.assertFalse(frame["limited"])
                self.assertFalse(frame["touch"])
                self.assertGreater(frame["tips"][side][2], stopped + 0.05)

    def test_unselected_scene_objects_wake_and_can_be_carried(self):
        # Feed the calibrated fixture through the dataset path. Unlike demo
        # mode it starts with every prop asleep and no G1 in the world.
        xml = catalog()["demo"].inputs()[0]
        assets = {
            b.get("name"): {"links": {"base": {"origin": list(map(float, b.get("pos").split()))}}}
            for b in ET.fromstring(xml).iter("body")
        }
        for side, key in (("left", "chalk"), ("right", "amber")):
            with self.subTest(side=side):
                sim = self.placed(xml, assets)
                self.assertFalse(sim.active)
                peak = 0
                motion = pick_and_place(side)
                for cmd in motion:
                    frame = sim.tick(cmd)
                    if key in frame["held"]:
                        peak = max(peak, frame["objects"][key][2])
                self.assertEqual(sim.active, {key})
                self.assertGreater(peak, 0.875)
                self.assertFalse(frame["held"])
                self.assertLess(abs(frame["objects"][key][1]), 0.17)
                self.assertAlmostEqual(frame["objects"][key][2], 0.805, delta=0.002)
                self.assertAlmostEqual(frame["time"], 0.032 * len(motion))
                self.assertEqual(sim.model.neq, 0)
                sim.reset()
                self.assertFalse(sim.active)


class CollectionTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        folder = self.root / "scenes" / "scene_000001"
        folder.mkdir(parents=True)
        xml = b"""<mujoco><worldbody><body name="door" pos=".4 0 .8">
          <joint name="door_handle" type="hinge" axis="0 0 1" pos="-.2 0 0" range="-1.3 1.3"/>
          <geom type="box" size=".2 .02 .3" mass="2"/>
        </body></worldbody></mujoco>"""
        data = {"assets": {"door": {"links": {"base": {"origin": [0.4, 0, 0.8]}}}}, "review": "private"}
        with ZipFile(folder / "code_rendering.pack", "w") as z:
            z.writestr("p21/interaction.xml", xml)
            z.writestr("p21/interaction.json", '{"objects":{}}')
            z.writestr("p21/scene.json", json.dumps(data))
            z.writestr("hf/viewer.js", 'throw Error("Do not load")')
            z.writestr("geometry.bin", b"mesh")
        self.scenes = catalog(self.root)

    def test_hinge_and_reset(self):
        sim = Session(self.scenes["scene_000001"])
        for _ in range(15):
            f = sim.tick({"drag": {"key": "door", "target": [0.52, 0.25, 0.8], "local": [0.17, 0, 0]}})
        self.assertGreater(f["objects"]["door"][1], 0.08)
        self.assertLessEqual(abs(sim.data.joint("door_handle").qpos[0]), 1.31)
        sim.reset()
        self.assertEqual(sim.frame()["objects"], {})

    def test_http_boundaries_and_isolation(self):
        srv = Server(self.scenes, 0)
        self.addCleanup(srv.server_close)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        self.addCleanup(srv.shutdown)
        base = "http://127.0.0.1:" + str(srv.server_port)

        def get(path):
            with urlopen(base + path, timeout=5) as r:
                return r.read()

        def post(**data):
            request = Request(
                base + "/api/action",
                data=json.dumps(data).encode(),
                headers={"Content-Type": "application/json"},
            )
            with urlopen(request, timeout=5) as r:
                return json.load(r)

        title = "VistaSim: An Agentic World Compiler for Physical AI"
        for path, product in (("/", "Studio"), ("/simple.html", "Playground")):
            html = get(path)
            self.assertIn(f"<title>{title} · {product}</title>".encode(), html)
            self.assertIn(b'/media/vistasim.svg', html)
        self.assertIn(b"<title>VistaSim</title>", get("/media/vistasim.svg"))
        self.assertEqual(len(json.loads(get("/api/catalog"))), 2)
        self.assertEqual(get("/designs/scene_000001/geometry.bin"), b"mesh")
        self.assertNotIn(b"private", get("/designs/scene_000001/p21/scene.json"))
        for path in [
            "/../physics.py",
            "/robot/unsupported/rig.json",
            "/robot/g1brainco/model.urdf",
            "/designs/scene_000001/fit/viewer.js",
            "/designs/scene_000001/code_rendering.pack",
            "/designs/scene_000001/../bench.xml",
        ]:
            with self.assertRaises(HTTPError) as error:
                get(path)
            self.assertEqual(error.exception.code, 404)
        scene = post(op="start", scene="scene_000001")
        self.assertNotIn("motion", scene)
        post(op="end", token=scene["token"])
        demo = post(op="start", scene="demo")
        for side in ("left", "right"):
            self.assertEqual(demo["motion"][side], pick_and_place(side))
        a, b = demo["token"], post(op="start", scene="demo")["token"]
        self.assertNotEqual(a, b)
        self.assertIn(b"pelvis", get("/robot/g1brainco/rig.json"))
        for cmd in ({"op": "start", "scene": "demo"}, {"op": "place", "token": a, "pose": [0, 0, 0]}):
            with self.assertRaises(HTTPError) as error:
                post(model="unsupported", **cmd)
            self.assertEqual(error.exception.code, 400)
        placed = post(op="place", token=a, pose=[0, 0, 0])
        self.assertEqual(placed["model"], "g1brainco")
        moved = post(op="step", token=a, wrist=[0.1, 0, 0], lean=0.1, grip=0)
        self.assertEqual(moved["controls"]["right"]["closure"], 1)
        self.assertEqual(post(op="home", token=a)["controls"], placed["controls"])
        post(op="step", token=a, base=[0.01, 0, 0])
        self.assertEqual(post(op="step", token=b)["q"][0], 0)
        post(op="end", token=a)
        with self.assertRaises(HTTPError):
            post(op="step", token=a)


if __name__ == "__main__":
    unittest.main()
