"""Optional integration test over each scene in a local dataset. No writes."""

import argparse
import json
import logging

from vistasim_studio.catalog import catalog
from vistasim_studio.physics import Session


def check(scene):
    sim = Session(scene)
    _, _, doc, _ = scene.inputs()
    for path in [
        "geometry.bin",
        "p21/interiors.bin",
        *(f"atlas{i}.jpg" for i in range(doc["atlas_count"])),
    ]:
        if not scene.resource(path):
            raise ValueError("Empty " + path)
    key = min(sim.movable)
    if scene.kind in ("p21", "pack"):
        binding = json.loads(
            scene.resource("fit/render107.json").read_bytes()
            if scene.kind == "p21"
            else scene.resource("fit/render107.json")
        )["binding"]
        assert binding["geometry"] == doc["geometry_sha256"]
        assert binding["interiors"] == doc.get("interiors_sha256", "")
        assert binding["parts"] == len(doc["geom"])
        assert sim.views and sim.start is not None
    sim.activate(key)
    sim.place([0, 0, 0])
    before = sim.frame()["objects"][key]
    after = sim.tick({"move": [0, 0, -0.005]})
    assert key in after["objects"] and len(before) == 7 and "pelvis" in after["robot"]
    assert after["model"] == "g1brainco" and after["controls"]["right"]["closure"] == 0
    assert set(after["camera"]) == {"head", "left_wrist", "right_wrist"}
    sim.home()
    assert after["objects"] == sim.frame()["objects"]
    json.dumps(after, allow_nan=False)
    print(scene.key, scene.kind, len(sim.movable), key, "OK", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root")
    scenes = catalog(parser.parse_args().root)
    errors = 0
    for scene in scenes.values():
        if scene.kind != "demo":
            try:
                check(scene)
            except Exception:
                errors += 1
                logging.getLogger(__name__).exception("%s %s FAILED", scene.key, scene.kind)
    print(f"{len(scenes) - 1} scenes, {errors} failures")
    raise SystemExit(bool(errors))
