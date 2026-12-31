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

## Roadmap

- [x] Package **VistaSim Studio and its browser UI** with two G1 pick-and-place demos.
- [x] Publish the **103-scene VistaSim Dataset** on Hugging Face.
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

## How VistaSim works

An agent compares the reconstructed room against the captured views, then refines the walls, furniture, and smaller objects. CodeRendering models the appearance of surfaces under light. The simulator uses physical properties such as mass and friction to determine how objects respond to contact.

<p align="center">
  <img src="./docs/images/room-gt.webp" width="32%" alt="Bedroom photograph">
  <img src="./docs/images/room-draft.webp" width="32%" alt="Initial bedroom geometry">
  <img src="./docs/images/room-final.webp" width="32%" alt="Final bedroom reconstruction">
  <br>
  <sub>The same bedroom from one viewpoint · Photograph → Initial reconstruction → Final reconstruction</sub>
</p>

### Materials and lighting up close

| Before fitting | After fitting |
| :---: | :---: |
| ![Headboard, cushions and bedside lamp before fitting](./docs/images/close-final.webp) | ![Headboard, cushions and bedside lamp after fitting](./docs/images/close-cr6.webp) |
| ![Folded towels on the bedspread before fitting](./docs/images/linen-final.webp) | ![Folded towels on the bedspread after fitting](./docs/images/linen-cr6.webp) |

<p align="center">
  <sub>The wall art uses manually refined textures. <a href="https://vistasim.github.io/VistaSim/#agentic-reconstruction">Compare all four views on the project page →</a></sub>
</p>

## Dataset

The [**VistaSim Dataset**](https://huggingface.co/datasets/VistaSim/VistaSim-Dataset) contains **103 indoor scenes** reconstructed from 87 ARKitScenes captures and 16 ScanNet captures.

[**Try a single demo →**](./studio/README.md#demo) Start with the kitchen (200 MB), the dining room (741 MB), or the display room (379 MB).

To download **all 103 scenes (35.68 GB)**, stop the workbench with `Ctrl+C` and run the following from the repository root in the same virtual environment. While the dataset is private, sign in with a Hugging Face account that has read access.

```bash
python -m pip install "huggingface_hub>=1.0"
hf auth login
hf download VistaSim/VistaSim-Dataset \
  --repo-type dataset \
  --local-dir ./VistaSim-Dataset
vistasim-studio --data ./VistaSim-Dataset
```

Open [Studio](http://127.0.0.1:19090/?lang=en) and choose a scene from the scene menu.

---

[Studio guide](./studio/README.md)
