<div align="center">

# VistaSim Studio

[![Project Page](https://img.shields.io/badge/Project-Page-0ea5e9.svg)](https://vistasim.github.io/VistaSim/)
[![GitHub](https://img.shields.io/badge/GitHub-VistaSim%2FVistaSim-181717?logo=github)](https://github.com/VistaSim/VistaSim)
[![Hugging Face Dataset](https://img.shields.io/badge/HuggingFace-VistaSim--Dataset-FFD21E?logo=huggingface&logoColor=000)](https://huggingface.co/datasets/VistaSim/VistaSim-Dataset)
[![Studio Quickstart](https://img.shields.io/badge/Studio-Quickstart-007ec6.svg)](#quickstart)

</div>

<p align="center">
  <img src="./docs/images/studio-g1-scene018-e1108bff.jpg" width="100%" alt="Unitree G1 in the kitchen of scene 018 in VistaSim Studio">
  <br>
  <sub>Unitree G1 in VistaSim Studio · Scene 018 · Kitchen</sub>
</p>

**VistaSim Studio** brings a simulated Unitree G1 into your browser. Explore indoor scenes, manipulate objects, and see what the robot sees through its head and wrist cameras.

[**Try a single demo →**](#demo) Start with the kitchen (200 MB), the dining room (741 MB), or the display room (379 MB).

## Quickstart

The built-in workbench runs without a dataset. You need a WebGL 2 browser and Python 3.11 or newer. The commands below use Python 3.12 on macOS or Linux. If you already have a clone, skip the first two commands and start from the repository root.

```bash
git clone --depth 1 --single-branch --branch main https://github.com/VistaSim/VistaSim.git
cd VistaSim

python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install ./studio
vistasim-studio
```

Keep the terminal open and launch [Studio](http://127.0.0.1:19090/?lang=en#demo) or [Playground](http://127.0.0.1:19090/simple.html#demo), the compact UI.

## Demo

Download one scene from the [**VistaSim Dataset**](https://huggingface.co/datasets/VistaSim/VistaSim-Dataset) or [get all 103 scenes](../README.md#dataset). The built-in workbench above needs no account.

### 1. Sign in

Stop the workbench with `Ctrl+C`. In the same terminal, install the [Hugging Face CLI](https://huggingface.co/docs/huggingface_hub/en/guides/cli) and sign in with an account that has access to the private dataset. If prompted, use a [read token](https://huggingface.co/settings/tokens).

```bash
python -m pip install "huggingface_hub>=1.0"
hf auth login
```

### 2. Choose a scene

From the repository root, run one command for a single demo or all three for the full demo set (1.32 GB). Each saves to `./VistaSim-Dataset`.

**018 · Kitchen · 200 MB**

```bash
hf download VistaSim/VistaSim-Dataset \
  --repo-type dataset \
  --local-dir ./VistaSim-Dataset \
  --include "scenes/scene_000018/*"
```

**070 · Dining room · 741 MB**

```bash
hf download VistaSim/VistaSim-Dataset \
  --repo-type dataset \
  --local-dir ./VistaSim-Dataset \
  --include "scenes/scene_000070/*"
```

**103 · Display room · 379 MB**

```bash
hf download VistaSim/VistaSim-Dataset \
  --repo-type dataset \
  --local-dir ./VistaSim-Dataset \
  --include "scenes/scene_000103/*"
```

### 3. Start Studio

This command finds all downloaded scenes.

```bash
vistasim-studio --data ./VistaSim-Dataset
```

Open a downloaded scene in HD with G1 at its recommended starting position.

[**018 · Kitchen →**](http://127.0.0.1:19090/?lang=en&light=hd&sample=1#018)　·　[**070 · Dining room →**](http://127.0.0.1:19090/?lang=en&light=hd&sample=1#070)　·　[**103 · Display room →**](http://127.0.0.1:19090/?lang=en&light=hd&sample=1#103)

---

[Project overview](../README.md)
