"""Check the motion of the actual G1 links, including the frames after key-up."""

import unittest
from types import SimpleNamespace

import numpy as np

from vistasim_studio.catalog import catalog
from vistasim_studio.physics import Session


def ankle(frame, side):
    return np.array(frame["robot"][side + "_ankle_roll_link"])


class WalkingTests(unittest.TestCase):
    def setUp(self):
        self.sim = Session(catalog()["demo"])

    def drive(self, delta, ticks, *, allowed=("",)):
        frames = [self.sim.frame()]
        for _ in range(ticks):
            frames.append(self.sim.tick({"walk": delta}))
        for _ in range(40):
            if not frames[-1]["controls"]["body"]["walking"]:
                break
            frames.append(self.sim.tick({}))
        for frame in frames:
            self.assertIn(frame["controls"]["body"]["blocked"], allowed)
        body = frames[-1]["controls"]["body"]
        self.assertFalse(body["walking"])
        self.assertEqual(body["support"], "both")
        np.testing.assert_allclose(self.sim.tick({})["q"], frames[-1]["q"], atol=1e-7)
        return frames

    def assert_footwork(self, frames):
        # Compare against the first pose of each stance, so gradual sliding
        # accumulates in the measurement even when each increment is tiny.
        for side in ("left", "right"):
            start = anchor = ankle(frames[0], side)
            peak = 0
            for frame in frames[1:]:
                pose = ankle(frame, side)
                support = frame["controls"]["body"]["support"]
                self.assertIn(support, ("left", "right", "both"))
                if support in (side, "both"):
                    if anchor is None:
                        anchor = pose
                    self.assertLess(np.linalg.norm(pose[:3] - anchor[:3]), 0.002)
                    self.assertGreater(abs(pose[3:] @ anchor[3:]), 0.99999)
                    self.assertAlmostEqual(pose[2], start[2], delta=0.002)
                else:
                    anchor = None
                    peak = max(peak, pose[2] - start[2])
            self.assertGreater(peak, 0.02)

    def test_walk_strafe_and_turn(self):
        # 0.20 m/s and 0.40 rad/s at the UI's 32 ms control interval.
        for axis, step in ((0, 0.0064), (1, 0.0064), (2, 0.0128)):
            for sign in (-1, 1):
                with self.subTest(axis=axis, sign=sign):
                    # Leave clearance for the forward run at the workbench.
                    self.sim.place([-0.8 if axis == 0 and sign > 0 else 0, 0, 0])
                    delta = np.eye(3)[axis] * step * sign
                    ticks = 81 if axis == 0 else 55
                    frames = self.drive(delta.tolist(), ticks)
                    self.assert_footwork(frames)
                    expected = frames[0]["q"][:3] + ticks * delta
                    np.testing.assert_allclose(frames[-1]["q"][:3], expected, atol=0.002)

    def test_heading_and_tap(self):
        self.sim.place([-0.8, 0, 0])
        turn = self.drive([0, 0, 0.0128], 55)[-1]
        x, y, yaw = turn["q"][:3]
        end = self.drive([0.0064, 0, 0], 36)[-1]
        direction = np.array([np.cos(yaw), np.sin(yaw)])
        np.testing.assert_allclose(end["q"][:2], [x, y] + direction * 0.0064 * 36, atol=0.002)
        tap = self.drive([-0.0064, 0, 0], 1)[-1]
        np.testing.assert_allclose(tap["q"][:2], end["q"][:2] - direction * 0.0064, atol=0.002)

    def test_stance_and_hand_pose(self):
        initial = self.sim.tick({"side": "left", "grip": 0.3, "wrist": [0.2, -0.1, 0.15]})
        posture = {"lean": 0.12, "roll": -0.1, "twist": 0.2, "crouch": 0.08}
        for target in (posture, dict.fromkeys(posture, 0)):
            frame = self.sim.tick(target)
            controls = frame["controls"]
            for name, value in target.items():
                lo, hi = controls["limits"][name]
                self.assertTrue(lo <= value <= hi)
                self.assertAlmostEqual(controls["body"][name], value)
            for key, axis in (("lean", "pitch"), ("roll", "roll"), ("twist", "yaw")):
                joint = self.sim.data.joint(f"waist_{axis}_joint")
                self.assertAlmostEqual(joint.qpos[0], target[key])
            drop = initial["robot"]["pelvis"][2] - frame["robot"]["pelvis"][2]
            self.assertAlmostEqual(drop, target["crouch"], delta=0.002)
            for side in ("left", "right"):
                np.testing.assert_allclose(ankle(frame, side), ankle(initial, side), atol=0.002)
            self.assertEqual(controls["left"], initial["controls"]["left"])
        end = self.drive([-0.0064, 0, 0], 31)[-1]
        self.assertEqual(end["controls"]["left"], initial["controls"]["left"])

    def test_crouched_reversal(self):
        # At maximum speed and crouch an ankle can reach its joint limit.
        # Reversing mid-step must always leave a feasible landing on release.
        for axis in (0, 1):
            with self.subTest(axis=axis):
                self.sim.place([-1, 0, 0])
                maximum = self.sim.frame()["controls"]["limits"]["crouch"][1]
                self.sim.tick({"crouch": maximum})
                delta = np.eye(3)[axis] * 0.0128
                for _ in range(5):
                    self.sim.tick({"walk": (-delta).tolist()})
                frames = self.drive(delta.tolist(), 24, allowed=("", "limit"))
                self.assertTrue(any(f["controls"]["body"]["walking"] for f in frames))
                for frame in frames:
                    self.assertNotEqual(frame["controls"]["body"]["support"], "none")

    def test_reject_invalid_motion_before_advancing(self):
        initial = self.sim.frame()
        for cmd in (
            {"walk": [0, 0]},
            {"walk": [0.01, 0.01, 0]},
            {"walk": [0, 0, float("nan")]},
            {"walk": [0, 0.0064, 0], "twist": float("inf")},
            {"crouch": float("nan")},
        ):
            with self.subTest(cmd=cmd):
                with self.assertRaises(ValueError):
                    self.sim.tick(cmd)
                self.assertEqual(self.sim.frame(), initial)

    def test_brake_at_workbench(self):
        for depth in (0, 0.12):
            self.sim.home()
            self.sim.tick({"crouch": depth})
            for _ in range(70):
                frame = self.sim.tick({"walk": [0.0064, 0, 0]})
                if frame["controls"]["body"]["blocked"]:
                    break
            self.assertEqual(frame["controls"]["body"]["blocked"], "obstacle")
            for _ in range(25):
                frame = self.sim.tick({})
            self.assertLess(frame["q"][0], 0.39)
            self.assertEqual(frame["controls"]["body"]["support"], "both")
            self.assertFalse(frame["controls"]["body"]["walking"])
            self.assertGreater(min(self.sim.data.contact.dist), -0.0015)

    def test_offset_floor_edge_and_model_rebuild(self):
        # A low scan origin and a small fixed prop beside a finite floor.
        xml = b"""<mujoco><worldbody>
          <geom name="boards:0" type="box" pos="0 0 -.641" size=".40 1 .06"/>
          <geom name="stool:0" type="box" pos="-.55 0 -.59" size=".15 .4 .01"/>
          <body name="cube" pos="0 .8 -.50">
            <freejoint/><geom type="box" size=".05 .05 .05" mass=".1"/>
          </body>
        </worldbody></mujoco>"""
        items = {"boards": {"kind": "floor"}, "stool": {"kind": "stool"}}
        doc = {"assets": {"cube": {"links": {"base": {"origin": [0, 0.8, -0.5]}}}}}
        sim = Session(SimpleNamespace(kind="p21", inputs=lambda: (xml, items, doc, {})))
        sim.place([-0.28, 0, 0])
        initial = sim.frame()
        self.assertAlmostEqual(initial["controls"]["body"]["floorZ"], -0.581)
        self.assertEqual(initial["controls"]["body"]["support"], "both")
        for i in range(20):
            frame = sim.tick({"walk": [-0.0064, 0, 0]})
            if i == 5:
                sim.activate("cube")
                self.assertEqual(sim.frame()["controls"], frame["controls"])
            if frame["controls"]["body"]["blocked"]:
                break
        self.assertEqual(frame["controls"]["body"]["blocked"], "floor")
        for _ in range(25):
            frame = sim.tick({})
        self.assertFalse(frame["controls"]["body"]["walking"])
        self.assertEqual(frame["controls"]["body"]["support"], "both")
        self.assertGreater(frame["q"][0], -0.352)
        self.assertLess(frame["q"][0], -0.30)
        self.assertFalse(sim.tick({"walk": [0.0064, 0, 0]})["controls"]["body"]["blocked"])

    def test_reset_mid_step(self):
        initial = self.sim.frame()
        for reset in (self.sim.home, self.sim.reset):
            for _ in range(20):
                frame = self.sim.tick({"walk": [-0.0064, 0, 0]})
                if frame["controls"]["body"]["support"] != "both":
                    break
            self.assertTrue(frame["controls"]["body"]["walking"])
            reset()
            idle = self.sim.tick({})
            self.assertEqual(idle["controls"]["body"], initial["controls"]["body"])
            np.testing.assert_allclose(idle["q"], initial["q"], atol=1e-7)


if __name__ == "__main__":
    unittest.main()
