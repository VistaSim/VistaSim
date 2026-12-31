"""Interactive scene runtime. Scene files are data, never Python modules."""

import xml.etree.ElementTree as ET
from copy import deepcopy
from threading import Lock

import mujoco as mj
import numpy as np
from scipy.spatial.transform import Rotation

from .arm import quat
from .devices import Connections, devices, movable_shower
from .fixtures import Fixtures, plumbing
from .gait import MAX_CROUCH, Blocked, Gait
from .interactions import Deformation, Inventory, validate_flex
from .unitree import CONFIG, MODEL, add_unitree


def vector(a, bound=100):
    x = np.asarray(a, dtype=float)
    if x.shape != (3,) or not np.isfinite(x).all() or max(abs(x)) > bound:
        raise ValueError("Expected a finite 3-vector within the workspace")
    return x


def scalar(x, bound=1):
    x = float(x)
    if not abs(x) <= bound:
        raise ValueError("Control out of range")
    return x


def read_world(raw):
    # Only compile inline primitives. In particular never resolve asset paths,
    # plugin names, includes, compiler directories or external entities in data.
    if b"<!" in raw or b"\x00" in raw:
        raise ValueError("Unsupported scene XML")
    root = ET.fromstring(raw)
    if root.tag != "mujoco" or root.find("worldbody") is None:
        raise ValueError("Missing worldbody")
    for item in root.iter():
        if item.tag in ("include", "plugin", "extension", "asset", "attach") or "file" in item.attrib:
            raise ValueError("External assets and plugins are disabled")
    world = root.find("worldbody")
    for body in [world, *world.iter("body")]:
        for item in list(body):
            if item.tag == "flexcomp":
                validate_flex(item)
            elif item.tag not in ("body", "geom", "freejoint", "joint", "inertial"):
                body.remove(item)
            elif item.tag == "geom":
                if item.get("type") in ("mesh", "hfield", "sdf"):
                    raise ValueError("Only primitive collisions are supported")
                item.attrib.pop("material", None)
    return world


SIDES = ("left", "right")
ARM_JOINTS = (
    "shoulder_pitch",
    "shoulder_roll",
    "shoulder_yaw",
    "elbow",
    "wrist_roll",
    "wrist_pitch",
    "wrist_yaw",
)
DIGITS = ("thumb", "index", "middle", "ring", "pinky")
# Use the same calibrated curl for commands and feedback. A full URDF
# excursion would fold the fingertips through the opposing thumb.
CURL = 0.78
# Leave a small contact patch for the solver, without letting a prescribed
# hand pose drive through a surface or crush a trapped prop.
CONTACT_DEPTH = 0.0012


class Session:
    def __init__(self, scene):
        self.lock = Lock()
        self.scene = scene
        raw, objects, doc, config = scene.inputs()
        self.kinds = {name: item.get("kind") for name, item in objects.items()}
        self.world = read_world(raw)
        self.demo = scene.kind == "demo"
        self.views = config.get("views", [])
        self.start = config.get("start")
        self.reference = bool(config.get("transport") and config.get("profile"))
        self.keys = {}
        for owner, asset in doc.get("assets", {}).items():
            for link, data in asset.get("links", {}).items():
                key = owner if link == "base" else owner + "/" + link
                self.keys[key] = vector(data["origin"], 10000)
        wand = movable_shower(self.world, objects, doc.get("assets", {}))
        self.inventory = inv = Inventory(self.world, raw, objects, doc.get("assets", {}), self.keys)
        if wand:
            body, hose, eq = wand
            inv.link(body, hose)
            inv.constraints.append((eq, (body, hose)))
        devices(inv, doc.get("assets", {}))
        self.plumbing = plumbing(scene, doc, inv, raw)
        self.vessel_bodies = {v["body"] for v in self.plumbing.get("vessels", {}).values()}
        self.movable = set(inv.flex)
        for b in self.world.iter("body"):
            name = b.get("name")
            if not name or (b.find("joint") is None and b.find("freejoint") is None):
                continue
            if self.demo or name in self.keys:
                self.movable.add(name)
        self.reset()

    def reset(self):
        self.limited = {}
        self.placement_warning = False
        self.robot = MODEL if self.demo else None
        self.released = set()
        self.detached = set()
        self.connections = Connections(self.inventory)
        self.fixtures = Fixtures(self.inventory, self.plumbing)
        self.active = self.movable.copy() if self.demo else set()
        self.goal = np.zeros(3)
        self.compile()
        self.spawn = self.goal.copy()

    def compile(self, resume=False):
        # Wake picked articulated subtrees on demand. Inactive geometry still
        # participates in collision queries. Keep previously moved bodies live.
        xml = ET.Element("mujoco")
        ET.SubElement(xml, "compiler", angle="radian", autolimits="true", balanceinertia="true")
        ET.SubElement(xml, "option", timestep=".001", cone="elliptic", impratio="10", iterations="20")
        world = ET.SubElement(xml, "worldbody")
        previous = getattr(self, "gait", None) if resume and len(self.goal) > 3 else None
        if self.robot:
            limits, self.links = add_unitree(xml, world)
            self.drive = np.arange(len(limits) + 3)
        copy = deepcopy(self.world)
        self.inventory.install(xml, copy, self.active, self.released)
        if self.active.intersection(self.inventory.flex):
            xml.find("option").set("jacobian", "sparse")
        for b in copy.iter("body"):
            if b.get("name", "") in self.active:
                continue
            for item in [*b.findall("joint"), *b.findall("freejoint")]:
                b.remove(item)
        world.extend(copy)
        m = mj.MjModel.from_xml_string(ET.tostring(xml, encoding="unicode"))
        d = mj.MjData(m)
        if self.robot:
            self.waist = {
                key: m.joint(f"waist_{axis}_joint").id
                for key, axis in (("lean", "pitch"), ("twist", "yaw"), ("roll", "roll"))
            }
            self.arms = {
                side: np.array([m.joint(f"{side}_{name}_joint").id for name in ARM_JOINTS])
                for side in SIDES
            }
            self.digits = {
                side: {
                    digit: np.array(
                        [i for i in self.drive if m.joint(i).name.startswith(f"{side}_{digit}_")]
                    )
                    for digit in DIGITS
                }
                for side in SIDES
            }
            self.hands = {
                side: np.concatenate(list(groups.values())) for side, groups in self.digits.items()
            }
            if len(self.goal) == 3:
                self.goal = np.r_[
                    self.goal, [CONFIG["home"].get(m.joint(i).name, 0) for i in self.drive[3:]]
                ]
            self.lower, self.upper = np.array(
                [limits.get(m.joint(i).name, (-100, 100, 1))[:2] for i in self.drive]
            ).T
            self.scratch = mj.MjData(m)
            d.qpos[: len(self.goal)] = self.goal
        mj.mj_forward(m, d)
        deform = Deformation(m, d, self.inventory)
        self.origins = {}
        rigid = self.active - self.inventory.flex.keys()
        for key in rigid | self.inventory.follow:
            body = d.body(key)
            origin = self.keys.get(key, body.xpos)
            self.origins[key] = (body.xmat.reshape(3, 3).T.copy(), origin - body.xpos)
        if resume:
            d.time = self.data.time
            deform.resume(self.deform)
            for key in rigid:
                old, new = self.model.body(key), m.body(key)
                if old.jntnum[0] and new.jntnum[0]:
                    for j in range(int(old.jntnum[0])):
                        a, b = self.data.joint(old.jntadr[0] + j), d.joint(new.jntadr[0] + j)
                        b.qpos[:] = a.qpos
                        b.qvel[:] = a.qvel
            mj.mj_forward(m, d)
        self.model, self.data, self.deform = m, d, deform
        self.fixtures.bind(m, self.active)
        self.couplings = {}
        self.mechanisms = {}
        for key in rigid:
            helper = self.inventory.threads.get(key, self.inventory.guides.get(key, (key,))[0])
            if helper not in rigid:
                continue
            joint = m.body(helper).jntadr[0]
            if joint < 0 or not m.jnt_limited[joint]:
                continue
            self.mechanisms[key] = joint
            if key == helper:
                continue
            thread = key in self.inventory.threads
            name = "thread_" + key if thread else helper.removesuffix("guide") + "latch"
            eq = mj.mj_name2id(m, mj.mjtObj.mjOBJ_EQUALITY, name)
            if eq >= 0:
                stop = m.jnt_range[joint, 1] * 0.98 if thread else self.inventory.guides[key][1]
                self.couplings[key] = (eq, m.jnt_qposadr[joint], stop)
                if key in self.detached:
                    d.eq_active[eq] = 0
        # A joint-driven fixture can push a nearby unselected prop.
        self.collider = [m.body(i).name for i in m.geom_bodyid]
        self.gait = Gait(self, previous) if self.robot else None
        if self.robot:
            d.qpos[self.drive] = self.goal
            mj.mj_forward(m, d)
            self.upper_body = np.setdiff1d(self.drive[4:], self.gait.indices)
            # Map collision shapes back to the nearest movable visual link,
            # including fixed pads and child shapes of an articulated object.
            owners = [None] * m.nbody
            arms = [None] * m.nbody
            shoulders = {m.jnt_bodyid[joints[0]]: side for side, joints in self.arms.items()}
            for i in range(1, m.nbody):
                parent = m.body_parentid[i]
                key = m.body(i).name
                owners[i] = key if key in self.movable else owners[parent]
                arms[i] = shoulders.get(i, arms[parent])
            self.owners = [owners[i] for i in m.geom_bodyid]
            self.arm_side = [arms[i] for i in m.geom_bodyid]
            self.arm_geom = np.array([side is not None for side in self.arm_side])

    def activate(self, key):
        if key not in self.movable:
            raise ValueError("This part is fixed")
        self.limited = {}
        self.wake({key})

    def wake(self, keys):
        if keys - self.released:
            active = self.inventory.expand(self.active | keys, self.movable | self.inventory.dynamic)
            old = self.active, self.released
            self.active, self.released = active, self.released | keys
            try:
                self.compile(resume=True)
            except Exception:
                self.active, self.released = old
                raise

    def near_hands(self):
        # Include deformable collisions before the fingertips arrive.
        tips = np.stack([self.data.site("ee_" + side).xpos for side in SIDES])
        nearby = {
            k
            for k, (lo, hi) in self.inventory.bounds.items()
            if k in self.movable
            and k not in self.active
            and np.any(np.all((lo - 0.12 <= tips) & (tips <= hi + 0.12), axis=1))
        }
        if nearby:
            self.wake(nearby)

    def place(self, pose, model=MODEL):
        if model != MODEL:
            raise ValueError("Unknown robot")
        self.goal = vector(pose).copy() if pose is not None else np.zeros(3)
        self.limited = {}
        self.placement_warning = False
        self.robot = model if pose is not None else None
        self.compile(resume=True)
        self.spawn = self.goal.copy()

    def home(self):
        """Return the robot to the accepted placement without stepping the world."""
        if not self.robot:
            raise ValueError("Place a robot first")
        self.limited = {}
        self.goal[:] = self.spawn
        self.gait.reset(self)
        self.data.qpos[self.drive] = self.goal
        self.data.qvel[self.drive] = 0
        self.data.qfrc_applied[self.drive] = 0
        mj.mj_forward(self.model, self.data)

    def clearance(self, at):
        """Try several approach headings and offsets before enabling contact."""
        target = vector(at)
        m, d = self.model, self.data
        robot = np.array([m.body(i).name.startswith("rb/") for i in m.geom_bodyid])
        yaw = self.goal[2]
        offset = Rotation.from_euler("z", -yaw).apply(target - np.r_[self.goal[:2], 0])
        # Try narrow gaps near the target before backing away. A colliding
        # initial pose cannot be repaired by contact forces on a driven arm.
        turns = (0, 0.45, -0.45, 0.9, -0.9, 1.55, -1.55, 2.35, -2.35, np.pi)
        turns += tuple(sign * a for a in (0.22, 0.68, 1.22, 1.95, 2.75) for sign in (1, -1))
        for extra in (0, 0.12, 0.25, 0.45, 0.7, 0.95, 1.25, 1.6):
            for turn in turns:
                angle = yaw + turn
                base = target - Rotation.from_euler("z", angle).apply(offset + [extra, 0, 0])
                candidate = self.goal.copy()
                center = np.array([*base[:2], angle])
                try:
                    self.gait.solve(self, candidate, center, self.gait.targets(center), 0, 0)
                except Blocked:
                    continue
                d.qpos[self.drive] = candidate
                mj.mj_fwdKinematics(m, d)
                mj.mj_collision(m, d)
                if self.gait.feedback(d)["support"] != "both":
                    continue
                hit = ((d.contact.geom >= 0) & robot[d.contact.geom]).any(axis=1)
                if np.any(d.contact.dist[hit] < -0.00025):
                    continue
                self.goal[:] = candidate
                self.gait.reset(self)
                d.qpos[self.drive] = self.goal
                self.spawn = self.goal.copy()
                self.placement_warning = extra >= 0.45
                mj.mj_forward(m, d)
                return
        self.place(None)
        self.placement_warning = True

    def jog(self, side, delta):
        m, d = self.model, self.scratch
        joints = self.arms[side]
        d.qpos[:] = self.data.qpos
        d.qpos[: len(self.goal)] = self.goal
        site = d.site("ee_" + side)
        jp, jr = np.empty((2, 3, m.nv))
        for i in range(5):
            mj.mj_fwdPosition(m, d)
            if not i:
                target = site.xpos + delta
                orientation = site.xmat.reshape(3, 3).copy()
            rot = Rotation.from_matrix(orientation @ site.xmat.reshape(3, 3).T).as_rotvec()
            residual = np.r_[target - site.xpos, 0.04 * rot]
            if np.linalg.norm(residual) < 0.00005:
                break
            mj.mj_jacSite(m, d, jp, jr, site.id)
            jac = np.vstack((jp[:, joints], 0.04 * jr[:, joints]))
            dq = jac.T @ np.linalg.solve(jac @ jac.T + 0.0016 * np.eye(6), residual)
            d.qpos[joints] = np.clip(d.qpos[joints] + dq, self.lower[joints], self.upper[joints])
        self.goal[joints] += np.clip(d.qpos[joints] - self.goal[joints], -0.10, 0.10)

    def arm_contacts(self, data):
        """Deepest point for each arm/scene geom pair, independent of pair order."""
        pairs = data.contact.geom
        depths = {}
        for i in np.flatnonzero(((pairs >= 0) & self.arm_geom[pairs]).any(axis=1)):
            a, b = pairs[i]
            if a < 0 or not self.arm_side[a]:
                a, b = b, a
            if b < 0:
                b = -1 - int(max(data.contact.flex[i]))
            elif self.arm_side[b]:
                continue
            depths[a, b] = max(depths.get((a, b), 0), -data.contact.dist[i])
        return depths

    def contact_name(self, obj):
        if obj < 0:
            return mj.mj_id2name(self.model, mj.mjtObj.mjOBJ_FLEX, -1 - obj)
        return self.owners[obj] or self.model.geom(obj).name.partition(":")[0] or "surface"

    def probe(self, pose):
        d = self.scratch
        d.qpos[:] = self.data.qpos
        d.qpos[self.drive] = pose
        mj.mj_fwdKinematics(self.model, d)
        mj.mj_collision(self.model, d)
        return self.arm_contacts(d)

    def constrain(self, current, candidate):
        """Check the next millisecond against the *current* moving scene."""
        contacts = self.probe(candidate)
        if not contacts:
            return
        asleep = {self.owners[g] for _, g in contacts if g >= 0 and self.owners[g]} - self.active
        if asleep:
            self.wake(asleep)
            # Recompilation changes geom IDs and the size of the state vector.
            contacts = self.probe(candidate)
        deep = [(pair, depth) for pair, depth in contacts.items() if depth > CONTACT_DEPTH]
        if not deep:
            return
        # Keep the validated footstep. Compare both poses at the same scene
        # time so that withdrawing from an existing contact is always allowed.
        stopped = candidate.copy()
        stopped[self.upper_body] = current[self.upper_body]
        before = self.probe(stopped)
        for pair, depth in deep:
            if depth > before.get(pair, 0) + 1e-8:
                pad, obj = pair
                self.limited[self.arm_side[pad]] = self.contact_name(obj)
                candidate[:] = stopped
                return

    def wake_contacts(self):
        if not self.fixtures.drives:
            return
        pending = set()
        for a, b in self.data.contact.geom:
            if a < 0 or b < 0:
                continue
            for i, j in ((a, b), (b, a)):
                key = self.collider[j]
                if self.collider[i] in self.fixtures.drives and key in self.movable - self.active:
                    pending.add(key)
        if pending:
            self.wake(pending)

    def tick(self, cmd):
        side = cmd.get("side", "right")
        if side not in SIDES:
            raise ValueError("Unknown arm")
        walk = cmd.get("walk", cmd.get("base"))
        if walk is not None:
            walk = vector(walk, 0.026)
            if np.linalg.norm(walk[:2]) > 0.013:
                raise ValueError("Step exceeds walking speed")
        move = vector(cmd["move"], 0.02) if "move" in cmd else None
        wrist = vector(cmd["wrist"]) if "wrist" in cmd else None
        waist = {key: scalar(cmd[key], 100) for key in ("lean", "twist", "roll") if key in cmd}
        crouch = np.clip(scalar(cmd["crouch"]), 0, MAX_CROUCH) if "crouch" in cmd else None
        grip = np.clip(scalar(cmd["grip"]), 0, 1) if "grip" in cmd else None
        # A digit target is a fraction of its calibrated curl, not a joint angle.
        curls = cmd.get("fingers", {})
        if not isinstance(curls, dict) or curls.keys() - set(DIGITS):
            raise ValueError("Unknown finger")
        if curls and (not self.robot or grip is not None or "joint" in cmd):
            raise ValueError("Use either finger, whole-hand or joint controls")
        curls = {key: scalar(value) for key, value in curls.items()}
        if any(value < 0 for value in curls.values()):
            raise ValueError("Finger closure must be between 0 and 1")
        if "joint" in cmd:
            index = int(cmd["joint"])
            if not self.robot or index not in self.drive or index < 4:
                raise ValueError("Unknown joint")
            angle = scalar(cmd["angle"], 0.08)
        action = cmd.get("fixture")
        if action is not None:
            if action not in self.inventory.actions:
                raise ValueError("Unknown fixture")
            value = scalar(cmd.get("value", 1))
            if value < 0:
                raise ValueError("Negative opening")
            item = self.inventory.actions[action]
            if item["kind"] == "plug":
                self.connections.command(self, action, bool(value))
            else:
                mix = scalar(cmd.get("mix", self.fixtures.mix.get(action, 0.5)))
                if mix < 0:
                    raise ValueError("Invalid mixer position")
                self.fixtures.configure(action, mix, cmd.get("outlet"), cmd.get("lamp"))
                if not cmd.get("configure"):
                    self.wake(set(item["buttons"]))
                    self.fixtures.command(action, value, self.data.time)
        if self.robot and self.inventory.bounds:
            self.near_hands()
        drag = cmd.get("drag")
        flexible = False
        tilt = None
        if drag:
            target = vector(drag["target"])
            key = drag["key"]
            if "tilt" in drag:
                if key not in self.vessel_bodies:
                    raise ValueError("Only open vessels have a pouring control")
                tilt = Rotation.from_rotvec(vector(drag["tilt"], 2.5)).as_matrix()
            self.activate(key)
            self.fixtures.drives.pop(key, None)
            flexible = key in self.deform.slices
            if flexible:
                self.deform.drag(key, vector(drag["point"]), target, drag.get("material"))
            else:
                inverse, offset = self.origins[key]
                local = inverse @ (offset + vector(drag.get("local", [0, 0, 0])))
        if not flexible:
            self.deform.pull = None
        m, d = self.model, self.data
        steps = 32
        if self.robot:
            if (
                any(k in cmd for k in ("move", "wrist", "grip", "joint", "walk", "base", "drag"))
                or curls
                or waist
                or crouch is not None
            ):
                self.limited = {}
            start = d.qpos[self.drive].copy()
            rot = Rotation.from_euler("z", self.goal[2])
            self.gait.advance(self, walk, self.gait.crouch if crouch is None else crouch)
            if move is not None:
                self.jog(side, rot.apply(move))
            if "joint" in cmd:
                self.goal[index] += angle
            for key, value in waist.items():
                self.goal[self.waist[key]] = value
            if wrist is not None:
                self.goal[self.arms[side][-3:]] = wrist
            if grip is not None:
                fingers = self.hands[side]
                self.goal[fingers] = self.upper[fingers] * CURL * (1 - grip)
            for digit, closure in curls.items():
                ids = self.digits[side][digit]
                self.goal[ids] = self.upper[ids] * CURL * closure
            self.goal[3:] = np.clip(self.goal[3:], self.lower[3:], self.upper[3:])
            diff = self.goal[self.drive] - start
            velocity = diff / (steps * m.opt.timestep)
            guarded = not self.demo and np.any(diff)
            current = start
        for i in range(steps):
            if self.robot:
                if guarded:
                    candidate = current + diff / steps
                    self.constrain(current, candidate)
                    m, d = self.model, self.data
                    velocity = (candidate - current) / m.opt.timestep
                    d.qpos[self.drive] = current
                    current = candidate
                else:
                    d.qpos[self.drive] = start + i / steps * diff
                d.qvel[self.drive] = velocity
                d.qfrc_applied[self.drive] = d.qfrc_bias[self.drive]
            if m.nflex:
                d.xfrc_applied[:] = 0
                mj.mj_step1(m, d)
                self.deform.forces()
            if self.connections.targets:
                self.connections.drive(self)
            if self.fixtures.joints:
                self.fixtures.apply(m, d)
            if drag and not flexible:
                b = d.body(drag["key"])
                v = np.zeros(6)
                mj.mj_objectVelocity(m, d, mj.mjtObj.mjOBJ_BODY, b.id, v, 0)
                point = b.xpos + b.xmat.reshape(3, 3) @ local
                lever = point - b.xipos
                speed = v[3:] + np.cross(v[:3], lever)
                delta = np.clip(target - point, -0.13, 0.13)
                mass = m.body_mass[b.id]
                # Apply force at the hit point, including torque about the
                # centre of mass. A handle can therefore turn a hinge.
                inertia = max(m.body_inertia[b.id].max(), 1e-9)
                scale = 1 / (1 + mass * lever.dot(lever) / inertia)
                force = scale * mass * (1100 * delta - 57 * speed)
                if drag["key"] in self.mechanisms and drag["key"] not in self.detached:
                    force = np.clip(320 * delta - 1.2 * speed, -5, 5)
                b.xfrc_applied[:3] = force - mass * m.opt.gravity
                b.xfrc_applied[3:] = np.cross(lever, force)
                if tilt is not None:
                    # A bounded virtual wrist torque, never a pose override.
                    # Preserve the grab point and let contacts resist pouring.
                    current_rotation = b.xmat.reshape(3, 3) @ inverse
                    error = Rotation.from_matrix(tilt @ current_rotation.T).as_rotvec()
                    b.xfrc_applied[3:] += np.clip(inertia * (600 * error - 45 * v[:3]), -0.6, 0.6)
            if m.nflex:
                mj.mj_step2(m, d)
            else:
                mj.mj_step(m, d)
            for key, (eq, q, stop) in self.couplings.items():
                if key not in self.connections.targets and d.eq_active[eq] and d.qpos[q] >= stop:
                    d.eq_active[eq] = 0
                    self.detached.add(key)
            if self.connections.plugs and self.couplings:
                self.connections.observe(self, drag)
            if self.fixtures.joints or self.fixtures.water:
                self.fixtures.observe(d, m.opt.timestep, self.connections)
        if self.fixtures.drives:
            self.wake_contacts()
            m, d = self.model, self.data
        if drag or m.nflex:
            d.xfrc_applied[:] = 0
        if self.robot:
            if guarded and self.limited:
                self.goal[self.upper_body] = current[self.upper_body]
            d.qpos[self.drive] = self.goal[self.drive]
            d.qvel[self.drive] = 0
        mj.mj_forward(m, d)
        return self.frame()

    def cameras(self):
        out = {}
        for name in CONFIG["cameras"]:
            site = self.data.site("eye_" + name)
            out[name] = np.r_[site.xpos, quat(site.xmat.reshape(3, 3))].tolist()
        return out

    def controls(self):
        q = self.data.qpos
        limits = {key: [self.lower[i], self.upper[i]] for key, i in self.waist.items()}
        limits["crouch"] = [0, MAX_CROUCH]
        body = {key: q[i] for key, i in self.waist.items()}
        body.update(self.gait.feedback(self.data))
        result = {"body": body, "limits": limits}
        for side in SIDES:
            wrist = self.arms[side][-3:]
            fingers = self.hands[side]
            closure = np.mean(q[fingers] / (self.upper[fingers] * CURL))
            result[side] = {
                "wrist": q[wrist].tolist(),
                "closure": float(np.clip(closure, 0, 1)),
                "fingers": {
                    digit: float(np.clip(np.mean(q[ids] / (self.upper[ids] * CURL)), 0, 1))
                    for digit, ids in self.digits[side].items()
                },
            }
            limits[side] = np.column_stack((self.lower[wrist], self.upper[wrist])).tolist()
        return result

    def hand_contacts(self):
        """Report opposing contacts on one hand, without attaching objects."""
        contacts = {}
        for i, (a, b) in enumerate(self.data.contact.geom):
            for pad, obj in ((a, b), (b, a)):
                if pad < 0:
                    continue
                key = (
                    self.owners[obj]
                    if obj >= 0
                    else self.contact_name(-1 - int(max(self.data.contact.flex[i])))
                )
                if key not in self.active:
                    continue
                name = self.model.geom(pad).name
                if not name.startswith("rb/"):
                    continue
                side, _, link = name[3:].partition("_")
                digit = link.partition("_")[0]
                if side in SIDES and digit in DIGITS:
                    contacts.setdefault((key, side), set()).add(digit)
        paired = {side: [] for side in SIDES}
        for (key, side), digits in sorted(contacts.items()):
            if "thumb" in digits and len(digits) > 1:
                paired[side].append(key)
        return paired

    def frame(self):
        d = self.data
        result = {"objects": {}, "time": d.time, "overlap": self.placement_warning}
        self.fixtures.poses(d, self.origins)
        power = self.connections.power(self.fixtures.active)
        result.update(
            powered=power,
            connected=self.connections.connected.copy(),
            mix=self.fixtures.mix.copy(),
            routes=self.fixtures.routes.copy(),
            targets=self.fixtures.targets.copy(),
            flex={k: self.deform.points(k).tolist() for k in self.deform.slices},
            rest=self.deform.rest,
            water={k: v.copy() for k, v in self.fixtures.water.items()},
            switches={
                k: self.connections.connected.get(k, on and power.get(k, True))
                for k, on in self.fixtures.active.items()
            },
            opening=self.fixtures.opening.copy(),
            actuating=bool(self.fixtures.drives),
        )
        for key, (inverse, offset) in self.origins.items():
            b = d.body(key)
            r = b.xmat.reshape(3, 3) @ inverse
            result["objects"][key] = np.r_[b.xpos + r @ offset, quat(r)].tolist()
        if self.robot:
            result["camera"] = self.cameras()
            contacts = self.hand_contacts()
            result["held"] = sorted(set(contacts["left"] + contacts["right"]))
            result["controls"] = self.controls()
            if not self.demo:
                result["limited"] = self.limited
                result["touch"] = {
                    self.arm_side[pad]: self.contact_name(obj) for pad, obj in self.arm_contacts(d)
                }
            for side in SIDES:
                result["controls"][side]["contacts"] = contacts[side]
            result["model"] = self.robot
            result["robot"] = {}
            result["joints"] = {int(i): self.model.joint(i).name for i in self.drive if i >= 4}
            for key in self.links:
                b = d.body("rb/" + key)
                result["robot"][key] = np.r_[b.xpos, b.xquat].tolist()
            result["q"] = d.qpos[: len(self.goal)].tolist()
            result["tips"] = {k: d.site("ee_" + k).xpos.tolist() for k in SIDES}
        return result
