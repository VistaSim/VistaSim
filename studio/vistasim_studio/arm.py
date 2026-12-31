"""URDF conversion helpers for MuJoCo. SI units, radians and Z up."""

import xml.etree.ElementTree as E

import numpy as np
from scipy.spatial.transform import Rotation as Rot


def vec(a):
    return " ".join(str(float(v)) for v in a)


def quat(r):
    return np.roll(Rot.from_matrix(r).as_quat(), 1)


def from_origin(t):
    o = t.find("origin")
    if o is None:
        return np.zeros(3), np.eye(3)
    return np.fromstring(o.get("xyz", "0 0 0"), sep=" "), Rot.from_euler(
        "xyz", np.fromstring(o.get("rpy", "0 0 0"), sep=" ")
    ).as_matrix()


def add_mass(body, m, c, T):
    d, U = np.linalg.eigh(np.array(T))
    U[:, 0] *= np.linalg.det(U)
    E.SubElement(body, "inertial", mass=str(m), pos=vec(c), quat=vec(quat(U)), diaginertia=vec(d))
