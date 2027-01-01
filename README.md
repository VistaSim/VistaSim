# Project page

[Project page](index.html) · [Code](https://github.com/VistaSim/VistaSim) · [Dataset](https://huggingface.co/datasets/VistaSim/VistaSim-Dataset) · [Kitchen teaser (PDF, 50 views)](teaser.pdf)

<!-- [Quantitative results](index.html#results) -->

The [reconstruction walkthrough](index.html#agentic-reconstruction) pairs the pipeline with a bedroom comparison. The [scene gallery](index.html#dataset) lists all 103 release IDs. Search by room, scene ID or capture ID and open a card to see its 3D cutaway or copy the Studio download command.

## Credits

[Scene, object and robot sources](assets/pool/sources.md) · [Third-party notices](assets/pool/notices.txt)

The scene gallery includes 87 [ARKitScenes](https://github.com/apple/ARKitScenes) and 16 [ScanNet](http://www.scan-net.org/) reconstructions. Images include earlier builds matched by source capture. Scene IDs, object counts and download sizes in `dataset.js` come from the [release index](https://huggingface.co/datasets/VistaSim/VistaSim-Dataset/blob/main/env_index.csv). Each ID maps to a thumbnail and a larger preview under `images/scenes/`.

The [360° gallery](index.html#gallery) uses six reconstructed scenes from VistaSim v0.1.0. Each RGB panorama shares a camera with its depth, mesh, normal and instance segmentation views. The [camera metadata](assets/gallery/cameras.json) records the release IDs and source captures.

| Room | Release scene | ARKitScenes capture |
| --- | --- | --- |
| Kitchen | `scene_000062` | 47331654 |
| Living Room | `scene_000055` | 47115525 |
| Bedroom | `scene_000048` | 45662943 |
| Dining Room | `scene_000061` | 47331644 |
| Library | `scene_000036` | 43649382 |
| Bathroom | `scene_000054` | 47115469 |

Bedroom input thumbnails and reconstruction based on [ARKitScenes](https://github.com/apple/ARKitScenes) capture 42899734 and espresso station based on capture 42899714, © 2021 Apple Inc. [Dataset terms](https://github.com/apple/ARKitScenes/blob/main/LICENSE).

NYC images by the [Zip-NeRF](https://jonbarron.info/zipnerf/) and [SMERF](https://smerf-3d.github.io/) teams, with [room grouping by KevinXu02](https://huggingface.co/datasets/KevinXu02/smerf-room-sequences), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Images have been resized, cropped and re-encoded. Simulated views depict reconstructed scenes with changes to objects, lighting and camera response. Robot models include assets from [Unitree](https://github.com/unitreerobotics/unitree_ros) and [Rainbow Robotics](https://github.com/RainbowRobotics/rby1-sdk). Page design inspired by [TRELLIS.2](https://microsoft.github.io/TRELLIS.2/).
