"""Kinematic stepping for G1, adapted from the SimEngine foot IK solver.

Only the swing foot gets a new target. Ankle targets, including heading,
stay in world coordinates while the pelvis translates, turns or squats.
"""

import mujoco as mj
import numpy as np
from scipy.spatial.transform import Rotation

MAX_CROUCH = 0.12
PRESS = 0.00015
BODY, OBSTACLE, GROUND = 1, 2, 4
SOLES = (8, 16)
ROBOT = BODY | SOLES[0] | SOLES[1]
SIDES = ("left", "right")
LEG = ("hip_pitch", "hip_roll", "hip_yaw", "knee", "ankle_pitch", "ankle_roll")


def yaw_matrix(angle):
    c, s = np.cos(angle), np.sin(angle)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


class Blocked(Exception):
    """An unsupported, obstructed or unreachable step."""


class Gait:
    def __init__(self, sim, previous=None):
        m, d = sim.model, sim.scratch
        self.legs = np.array([[m.joint(f"{s}_{k}_joint").id for k in LEG] for s in SIDES])
        self.ankles = m.jnt_bodyid[self.legs[:, -1]]
        self.soles = [np.flatnonzero(m.geom_bodyid == a) for a in self.ankles]
        self.indices = np.r_[3, self.legs.ravel()]
        self.jac = np.empty((6, m.nv))
        mj.mj_fwdKinematics(m, d)
        self.offsets = d.xpos[self.ankles].copy()
        self.pads = d.geom_xpos[self.soles, :2].copy()
        self.bottom = np.array([(d.geom_xpos[g, 2] - m.geom_size[g, 0]).min() for g in self.soles])
        # Ground may be a tiled floor or low rug. Never use moving props
        # or the tops of nearby furniture as ground.
        plane = m.geom_type == mj.mjtGeom.mjGEOM_PLANE
        top = d.geom_xpos[:, 2] + np.where(plane, 0, m.geom_size[:, 2])
        box = m.geom_type == mj.mjtGeom.mjGEOM_BOX
        robot = np.array([m.body(i).name.startswith("rb/") for i in m.geom_bodyid])
        fixed = (m.body_weldid[m.geom_bodyid] == 0) & ~robot
        kinds = np.array([sim.kinds.get(m.geom(i).name.partition(":")[0]) for i in range(m.ngeom)])
        flat = fixed & (plane | box) & (d.geom_xmat[:, 8] > 0.99999)
        # Rooms can have different floor levels. Pick the closest labelled
        # slab at placement and keep that level when waking nearby objects.
        slabs = np.flatnonzero(flat & (kinds == "floor"))
        self.floor_z = 0.0
        if previous is not None:
            self.floor_z = previous.floor_z
        elif len(slabs):
            delta = sim.goal[:2] - d.geom_xpos[slabs, :2]
            axes = d.geom_xmat[slabs].reshape(-1, 3, 3)[:, :2, :2]
            half = m.geom_size[slabs, :2]
            outside = np.maximum(np.abs(np.einsum("fi,fij->fj", delta, axes)) - half, 0)
            nearest = np.lexsort((-half.prod(1), np.linalg.norm(outside, axis=1)))[0]
            self.floor_z = float(top[slabs[nearest]])
        floor = flat & (np.abs(top - self.floor_z) <= 0.05)
        if len(slabs):
            floor &= plane | np.isin(kinds, ("floor", "rug", "carpet", "tile_finish", "mat"))
        sim.lower[3] += self.floor_z
        sim.upper[3] += self.floor_z
        self.center_xy = d.geom_xpos[floor, :2].copy()
        self.axes = d.geom_xmat[floor].reshape(-1, 3, 3)[:, :2, :2]
        self.half = np.where(plane[floor, None], np.inf, m.geom_size[floor, :2])
        self.tops = top[floor]
        self.tags = np.zeros(m.ngeom, dtype=np.uint8)
        self.tags[robot] = BODY
        self.tags[fixed & ~floor] = OBSTACLE
        self.tags[floor] = GROUND
        for i, g in enumerate(self.soles):
            self.tags[g] = SOLES[i]
        if previous is not None:
            # Activating a scene object rebuilds MuJoCo. Keep the current
            # gait phase and anchors, never references into the old model.
            self.center, self.feet = previous.center, previous.feet
            self.trailing = previous.trailing
            self.phase, self.period, self.swing = previous.phase, previous.period, previous.swing
            self.crouch, self.blocked = previous.crouch, previous.blocked
        else:
            self.reset(sim)

    def targets(self, center):
        feet = np.empty((2, 4))
        feet[:, :3] = self.offsets @ yaw_matrix(center[2]).T
        feet[:, :2] += center[:2]
        feet[:, 3] = center[2]
        # Sample the four URDF pad locations, including across plank seams.
        pads = self.pads @ yaw_matrix(center[2])[:2, :2].T + center[:2]
        local = np.einsum("fpki,kij->fpkj", pads[:, :, None] - self.center_xy, self.axes)
        inside = (np.abs(local) <= self.half + 0.001).all(axis=3)
        if not inside.any(axis=2).all():
            raise Blocked("floor")
        level = np.where(inside, self.tops, -np.inf).max(axis=(1, 2))
        feet[:, 2] += level - self.bottom - PRESS
        return feet

    def reset(self, sim):
        self.trailing = False
        self.phase = self.swing = 0
        self.period = 12
        self.crouch = 0.0
        self.blocked = ""
        self.center = sim.goal[:3].copy()
        self.feet = None
        try:
            targets = self.targets(self.center)
            q = sim.goal.copy()
            self.solve(sim, q, self.center, targets, 0, 0)
            self.feet = targets
            sim.goal[:] = q
        except Blocked as error:
            self.blocked = str(error)

    def fit(self, sim, q, i, foot):
        m, d = sim.model, sim.scratch
        body, joints = self.ankles[i], self.legs[i]
        r = yaw_matrix(foot[3])
        # A standing G1 has straight knees. Seed the bent branch before
        # applying the full six-axis URDF Jacobian near that singularity.
        if q[joints[3]] < 0.02:
            q[joints[[0, 3, 4]]] = [-0.17, 0.34, -0.17]
        for _ in range(14):
            d.qpos[: len(q)] = q
            mj.mj_kinematics(m, d)
            rotation = Rotation.from_matrix(r @ d.xmat[body].reshape(3, 3).T).as_rotvec()
            error = np.concatenate((foot[:3] - d.xpos[body], rotation))
            if np.max(abs(error)) < 1e-8:
                return
            mj.mj_comPos(m, d)
            mj.mj_jacBody(m, d, self.jac[:3], self.jac[3:], body)
            try:
                dq = np.linalg.solve(self.jac[:, joints], error)
            except np.linalg.LinAlgError as exc:
                raise Blocked("limit") from exc
            q[joints] += np.clip(dq, -0.32, 0.32)
        raise Blocked("limit")

    def solve(self, sim, q, center, feet, crouch, wave):
        rot = yaw_matrix(center[2])
        q[:3] = center
        q[:2] += rot[:2, 1] * wave * 0.021
        # Lower the pelvis just enough for the supporting leg to reach,
        # smoothly returning to the calibrated hand height at rest.
        neutral = self.offsets @ rot.T
        neutral[:, :2] += q[:2]
        delta = feet[:, :3] - neutral
        extension = np.sum(delta[:, :2] ** 2, axis=1)
        # Deep squats leave little ankle pitch for a long stride. Rise
        # progressively with reach, returning to the requested depth at rest.
        reach = np.sqrt(max(extension))
        depth = min(crouch, max(0.035, MAX_CROUCH - 0.65 * reach - 0.045 * abs(wave)))
        q[3] = min(delta[:, 2] - 1.08 * extension) - depth - 0.010 * wave**2
        for i in range(2):
            if (
                extension[i] < 1e-18
                and abs(delta[i, 2] - q[3]) < 1e-10
                and abs(feet[i, 3] - q[2]) < 1e-10
            ):
                q[self.legs[i]] = 0
            else:
                self.fit(sim, q, i, feet[i])
        indices = self.indices
        if (
            not np.isfinite(q).all()
            or np.any(q[indices] < sim.lower[indices])
            or np.any(q[indices] > sim.upper[indices])
        ):
            raise Blocked("limit")

    def contacts(self, data):
        tags = np.where(data.contact.geom < 0, OBSTACLE, self.tags[data.contact.geom])
        return tags[:, 0] | tags[:, 1]

    def validate(self, sim, q, swing):
        m, d = sim.model, sim.scratch
        d.qpos[:] = sim.data.qpos
        d.qpos[: len(q)] = q
        mj.mj_fwdKinematics(m, d)
        mj.mj_collision(m, d)
        pairs = self.contacts(d)
        if np.any(((pairs & OBSTACLE) != 0) & ((pairs & ROBOT) != 0) & (d.contact.dist < -0.0015)):
            raise Blocked("obstacle")
        # A chair must still obstruct a stride after selection wakes its joints.
        # A prop already between the fingers is free to travel with that hand.
        if not sim.demo:
            moving = ((pairs & ROBOT) != 0) & ((pairs & (GROUND | OBSTACLE)) == 0)
            hits = d.contact.geom[moving & (d.contact.dist < -0.0015)]
            if len(hits):
                grips = sim.hand_contacts()
                for a, b in hits:
                    if not self.tags[a]:
                        a, b = b, a
                    if sim.owners[b] not in grips.get(sim.arm_side[a], ()):
                        raise Blocked("obstacle")
        for i in range(2):
            if i != swing and not np.any(pairs == (GROUND | SOLES[i])):
                raise Blocked("floor")

    def advance(self, sim, walk, crouch):
        """Advance one 32 ms control tick. Finish the trailing step on release."""
        moving = walk is not None and np.any(walk)
        if not moving and not self.phase and not self.trailing and crouch == self.crouch:
            return
        if self.feet is None:
            self.blocked = self.blocked or "floor"
            return
        if moving or crouch != self.crouch:
            self.blocked = ""
        try:
            self.step(sim, walk if moving else None, crouch)
        except Blocked as error:
            self.blocked = str(error)
            # Brake without advancing the center or swaying into the obstacle.
            if self.phase or self.trailing:
                try:
                    self.step(sim, None, self.crouch, landing=True)
                except Blocked:
                    # A new collision can also obstruct the recovery swing.
                    # Only use a double-support pose if it still passes validation.
                    try:
                        feet = self.targets(self.center)
                        q = sim.goal.copy()
                        self.solve(sim, q, self.center, feet, self.crouch, 0)
                        self.validate(sim, q, None)
                        self.feet = feet
                        sim.goal[:] = q
                    except Blocked:
                        self.feet = None
                    self.phase = 0
                    self.trailing = False

    def step(self, sim, walk, crouch, landing=False):
        q = sim.goal.copy()
        center = self.center.copy()
        swing, period, phase = self.swing, self.period, self.phase
        if walk is not None:
            center += yaw_matrix(center[2]) @ walk
            if not phase and not self.trailing:
                swing = int(walk[1] < 0 or walk[2] < 0)
            if not phase:
                period = 8 if abs(walk[1]) > 0.009 else 10 if np.linalg.norm(walk[:2]) > 0.009 else 12
        nominal = self.targets(center)
        # Only accept centers at which the operator can let go and stand.
        if walk is not None:
            self.solve(sim, q, center, nominal, crouch, 0)
            self.validate(sim, q, None)
            q[:] = sim.goal
        feet = self.feet.copy()
        wave = 0.0
        if walk is not None or phase or self.trailing:
            phase += 1
            t = phase / period

            # Smooth approach to a moving landing point. Predict the rest
            # of this step, and shorten it when the user releases the key.
            def blend(u):
                return u**3 * (10 + u * (-15 + 6 * u))

            prev = blend((phase - 1) / period)
            alpha = (blend(t) - prev) / (1 - prev)
            target = nominal[swing].copy()
            if walk is not None:
                target[[0, 1, 3]] += (period - phase) * (yaw_matrix(center[2]) @ walk)
            feet[swing] += alpha * (target - feet[swing])
            wave = (2 * swing - 1) * np.sin(np.pi * t) ** 2
            feet[swing, 2] = nominal[swing, 2] + 0.045 * abs(wave)
            if phase == period:
                feet[swing] = nominal[swing]
                wave = 0.0
                swing = 1 - swing
                phase = 0
        self.solve(sim, q, center, feet, crouch, 0 if landing else wave)
        self.validate(sim, q, swing if phase else None)
        sim.goal[:] = q
        self.center, self.feet, self.crouch = center, feet, crouch
        self.phase, self.swing, self.period = phase, swing, period
        self.trailing = not phase and not np.allclose(feet, nominal, atol=1e-8, rtol=0)

    def feedback(self, data):
        pairs = self.contacts(data)
        support = [s for i, s in enumerate(SIDES) if np.any(pairs == (GROUND | SOLES[i]))]
        return {
            "floorZ": self.floor_z,
            "crouch": self.crouch,
            "walking": bool(self.phase or self.trailing),
            "support": "both" if len(support) == 2 else support[0] if support else "none",
            "blocked": self.blocked,
        }
