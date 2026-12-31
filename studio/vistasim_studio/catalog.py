"""Read published data only. Never import or serve code from a scene."""

import json
import re
from dataclasses import dataclass
from pathlib import Path
from zipfile import ZipFile

DEMO = Path(__file__).with_name("bench.xml")
VISUAL = re.compile(r"(?:geometry\.bin|atlas\d+\.jpg|p21/(?:scene\.json|interiors\.bin))")
FIT = re.compile(
    r"fit/(?:render107\.json|surface\.json|(?:foot|surface|rgb|transfer|uv)\.deflate|hd/(?:exterior\.glb|[\w.-]+\.(?:jpg|png)))"
)
KEY = re.compile(r"[A-Za-z0-9][\w.-]{0,95}", re.ASCII)


@dataclass(frozen=True)
class Scene:
    key: str
    title: str
    root: Path | None
    kind: str

    def path(self, name):
        file = (self.root / name).resolve()
        if not file.is_relative_to(self.root) or not file.is_file():
            raise FileNotFoundError(name)
        return file

    def read(self, name, limit=64 << 20):
        if self.kind == "pack":
            with ZipFile(self.path("code_rendering.pack")) as archive:
                member = "hf/" + name[4:] if name.startswith("fit/") else name
                if archive.getinfo(member).file_size > limit:
                    raise ValueError("Scene entry too large")
                return archive.read(member)
        file = self.path(name)
        if file.stat().st_size > limit:
            raise ValueError("Scene entry too large")
        return file.read_bytes()

    def resource(self, name):
        if self.kind in ("pack", "p21") and name == "fit/settings.json":
            raw = json.loads(self.read("fit/config.json"))
            return json.dumps({k: raw.get(k) for k in ("profile", "hd", "transport")}).encode()
        if self.kind == "demo" or not (VISUAL.fullmatch(name) or FIT.fullmatch(name)):
            raise FileNotFoundError(name)
        if name == "p21/scene.json":
            path = "geometry/scene.json" if self.kind == "refined" else name
            data = json.loads(self.read(path))
            # Clients only need the rendering descriptors.
            fields = (
                "assets",
                "atlas_count",
                "baked_atlases",
                "geom",
                "geometry_sha256",
                "interiors_sha256",
                "kitchen_service",
                "lighting",
                "mirror_panels",
                "physics_version",
            )
            return json.dumps({k: data[k] for k in fields if k in data}).encode()
        if self.kind == "refined":
            if name.startswith("fit/"):
                raise FileNotFoundError(name)
            name = ("rendering/" if name.startswith("atlas") else "geometry/") + name.removeprefix(
                "p21/"
            )
        if self.kind == "pack":
            return self.read(name, 512 << 20)
        return self.path(name)

    def inputs(self):
        if self.kind == "demo":
            return DEMO.read_bytes(), {}, {}, {}
        if self.kind == "refined":
            xml = self.read("simulation/ready.xml")
            info = json.loads(self.read("simulation/objects.json"))
            geometry = self.read("geometry/scene.json")
            config = {}
        else:
            xml = self.read("p21/interaction.xml")
            info = json.loads(self.read("p21/interaction.json"))
            geometry = self.read("p21/scene.json")
            try:
                config = json.loads(self.read("fit/config.json"))
            except (FileNotFoundError, KeyError):
                config = {}
        return xml, info["objects"], json.loads(geometry), config


def catalog(path=None):
    scenes = {"demo": Scene("demo", "G1 workbench", None, "demo")}
    if path is None:
        return scenes
    root = Path(path).expanduser().resolve(strict=True)
    entries = {}
    manifest = root / "manifest.json"
    if manifest.is_file() and not manifest.is_symlink():
        entries = json.loads(manifest.read_bytes()).get("scenes", {})
        if not isinstance(entries, dict):
            entries = {}
    base = root / "scenes" if (root / "scenes").is_dir() else root
    if not base.resolve().is_relative_to(root):
        raise ValueError("Scene directory must be inside the dataset")
    for folder in [base, *sorted(base.iterdir())]:
        if not folder.is_dir() or folder.is_symlink():
            continue
        key = folder.name
        if not KEY.fullmatch(key) or key == "demo":
            continue
        if (folder / "code_rendering.pack").is_file():
            kind = "pack"
        elif (folder / "simulation/ready.xml").is_file() and (folder / "geometry/scene.json").is_file():
            kind = "refined"
        elif (folder / "p21/interaction.xml").is_file() and (folder / "geometry.bin").is_file():
            kind = "p21"
        else:
            continue
        title = entries.get(key, {}).get("title")
        if (
            not title
            and (folder / "review.json").is_file()
            and not (folder / "review.json").is_symlink()
        ):
            title = json.loads((folder / "review.json").read_bytes()).get("title")
        scenes[key] = Scene(key, title or key, folder, kind)
    if len(scenes) == 1:
        raise ValueError(
            "No supported scenes found. Point --data at a dataset, scenes directory or scene."
        )
    return scenes
