<div align="center">

# VistaSim: An Agentic World Compiler for Physical AI

[![Project Page](https://img.shields.io/badge/Project-Page-0ea5e9.svg)](https://vistasim.github.io/VistaSim/)
[![GitHub](https://img.shields.io/badge/GitHub-VistaSim%2FVistaSim-181717?logo=github)](https://github.com/VistaSim/VistaSim)
[![Hugging Face Dataset](https://img.shields.io/badge/HuggingFace-VistaSim--Dataset-FFD21E?logo=huggingface&logoColor=000)](https://huggingface.co/datasets/VistaSim/VistaSim-Dataset)
[![Studio Quickstart](https://img.shields.io/badge/Studio-Quickstart-007ec6.svg)](./studio/README.md#quickstart)

</div>

https://github.com/user-attachments/assets/8f79883a-aa09-40a1-a83e-fdd9e58c530b

<p align="center"><sub>Research demonstrations from the VistaSim project. The first release includes Studio and its browser UI for the Unitree G1.</sub></p>

**VistaSim** turns video and RGB-D captures of real spaces into editable 3D environments for physical AI. Researchers can rearrange objects, change the lighting, and test how a robot performs the same task under different conditions.

[Run Studio](#try-vistasim-studio) · [Explore the pipeline](#how-vistasim-works) · [Watch the demos](#demos) · [Browse 103 scenes](https://vistasim.github.io/VistaSim/#dataset)

## Roadmap

- [x] Package **VistaSim Studio and its browser UI** with two G1 pick-and-place demos.
- [x] Publish the **103-scene VistaSim Dataset** on Hugging Face.
- [ ] **Technical report** coming soon.
- [ ] Open-source the **VistaSim reconstruction pipeline** in **January 2027**.
- [ ] Add support for **more robot models** in VistaSim Studio.

## Try VistaSim Studio

In [**VistaSim Studio**](./studio/README.md), you can walk a simulated G1 through a room, move objects, and inspect a grasp from the robot’s head and wrist cameras.

The built-in workbench runs locally with Python 3.11+ and a WebGL 2 browser. The example below uses Python 3.12. You can try it before downloading any scenes.

```bash
git clone --depth 1 --single-branch --branch main https://github.com/VistaSim/VistaSim.git
cd VistaSim

# From the repository root on macOS or Linux
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install ./studio
vistasim-studio
```

Open the [G1 workbench](http://127.0.0.1:19090/?lang=en#demo) in your browser, or see the [Studio guide](./studio/README.md) for the compact UI and three demo scenes.

Try the left or right pick-and-place demo. Watch the block move to its target through the head camera, then switch to a wrist camera to see where the fingers make contact.

## How VistaSim works

The [interactive pipeline](https://vistasim.github.io/VistaSim/#agentic-reconstruction) follows a bedroom from the input photographs to the reconstructed room. The steps below describe the research pipeline. Studio runs the resulting scenes.

1. **Recover the layout.** VistaSim estimates camera poses and depth from video or uses calibrated RGB-D views. These measurements locate walls, furniture and smaller objects in the same coordinate system.
2. **Build an editable scene.** The agent assembles the layout and 3D assets into a scene program. It defines joints for moving parts and assigns collision geometry, mass and friction.
3. **Check and repair.** The agent compares rendered views with the capture and tests contacts and joint motion in simulation. For example, it can adjust a drawer’s travel, check for collisions as the drawer opens and revert the edit if verification fails.
4. **Fit materials and lighting.** CodeRendering models how surface materials and illumination contribute to each view. In the comparison below, look at the headboard fabric and the shadows between the folded towels.

<a name="materials-and-lighting-up-close"></a>

<p align="center">
  <img src="./docs/images/bedroom-reconstruction.svg" width="100%" alt="Bedroom reconstruction from photograph to fitted render. Close-ups of the headboard and folded towels compare materials and lighting before fitting on the left and after fitting on the right.">
  <br>
  <sub>The wall art uses manually refined textures. <a href="https://vistasim.github.io/VistaSim/#agentic-reconstruction">Compare all four views on the project page →</a></sub>
</p>

## Demos

| Demo | What to try on the project page |
| --- | --- |
| [Bedroom reconstruction](https://vistasim.github.io/VistaSim/#agentic-reconstruction) | Choose a camera view and drag the divider to compare the initial room with later revisions. |
| [360° rooms](https://vistasim.github.io/VistaSim/#gallery) | Look around six rooms and switch between RGB, depth, mesh, surface normals and instance masks from the same viewpoint. |
| [Espresso station](https://vistasim.github.io/VistaSim/#robot-interaction) | Control the robot to serve a cup of coffee on the orange saucer. |
| [Physical simulation](https://vistasim.github.io/VistaSim/#physical-simulation) | Compare how fluids, fabrics, rigid bodies, and soft bodies respond to the robot’s actions. |
| [Long-horizon tasks](https://vistasim.github.io/VistaSim/#long-horizon) | Watch the robot mix liquids, inspect industrial equipment, make coffee, assemble parts, deliver a tray, and sort items on a conveyor. |

## Dataset

The [**VistaSim Dataset**](https://huggingface.co/datasets/VistaSim/VistaSim-Dataset) contains **103 scenes**.

[![Sixty VistaSim room previews, including kitchens, bedrooms, offices and classrooms](./docs/images/scene-gallery.jpg)](https://vistasim.github.io/VistaSim/#dataset)

**[Browse all 103 scenes →](https://vistasim.github.io/VistaSim/#dataset)** Search by scene ID, then select a scene to rotate its 3D cutaway, open its files or copy a download command.

[**Try a single demo →**](./studio/README.md#demo) Start with the kitchen (200 MB), the dining room (741 MB), or the display room (379 MB).

To download **all 103 scenes (35.68 GB)**, stop the workbench with `Ctrl+C` and run the following from the repository root in the same virtual environment. No Hugging Face account is required.

```bash
python -m pip install "huggingface_hub>=1.0"
hf download VistaSim/VistaSim-Dataset \
  --repo-type dataset \
  --local-dir ./VistaSim-Dataset \
  --include "scenes/*" "env_index.csv" "manifest.json" "SHA256SUMS" "README.md"
vistasim-studio --data ./VistaSim-Dataset
```

Open [Studio](http://127.0.0.1:19090/?lang=en) and choose a scene from the scene menu.

---

[Studio guide](./studio/README.md)
