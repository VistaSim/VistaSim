"""Open-loop Unitree G1 pick and place for the bundled workbench."""


def pick_and_place(side):
    """Build ordinary step commands. All object motion comes from contact."""
    # The white and amber targets are mirrored about the XZ plane.
    # First align the open hand over its block. Wrist and waist are
    # absolute joint angles (rad), while base translation is relative (m).
    sign = {"right": 1, "left": -1}[side]
    x, y = 0.216153, -0.214435 * sign
    pitch = 0.153313
    initial = (0.0, 0.08, 0.0)
    grasp = (-1.39609 * sign, -0.474843, 0.316051 * sign)
    closure = 0.39
    motion = []

    def segment(count, command):
        for i in range(1, count + 1):
            motion.append({"side": side, **command(i / count)})

    def wrist(t):
        return [start + (end - start) * t for start, end in zip(initial, grasp)]

    segment(36, lambda t: {"walk": [x / 36, y / 36, 0], "wrist": wrist(t), "lean": -0.1 * t})
    segment(12, lambda _: {})
    segment(15, lambda t: {"lean": -0.1 + t * (pitch + 0.1)})
    segment(12, lambda t: {"grip": 1 - t * closure})

    # Lift, carry sideways and lower onto the tabletop.
    segment(16, lambda t: {"lean": pitch - t * 0.26})
    segment(24, lambda _: {"walk": [0, 0.0045 * sign, 0]})
    segment(12, lambda _: {})
    segment(16, lambda t: {"lean": pitch - 0.26 + t * 0.25})

    # Release before retracting the hand and returning to the initial pose.
    segment(12, lambda t: {"grip": 1 - (1 - t) * closure})
    segment(16, lambda t: {"lean": pitch - 0.01 - t * 0.25})
    segment(
        36,
        lambda t: {
            "walk": [-x / 36, -(y + 0.108 * sign) / 36, 0],
            "wrist": wrist(1 - t),
            "lean": (pitch - 0.26) * (1 - t),
        },
    )
    segment(12, lambda _: {})
    return motion
