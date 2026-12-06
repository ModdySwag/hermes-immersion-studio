#!/usr/bin/env python3
"""Fetch the segmentation pass: a 3.12 venv, its wheels and the three models.

Run once per machine from the repo root:

    python packer/seg-setup.py

`pack.py` calls `seg.py` through this venv and falls back to a warning when it
is absent, so a pack always works without it — sky/background/depth masks just
stay on their frame heuristics. Models are large (~450 MB) and gitignored.

Licences: skyseg MIT (JianyuanWang/skyseg), isnet-general-use Apache-2.0 (DIS,
via the rembg release), Depth Anything V2 small Apache-2.0 (onnx-community).
"""
import os
import subprocess
import sys
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
PY = os.path.join(HERE, ".venv", "Scripts", "python.exe")
MODELS = os.path.join(HERE, "models")

WHEELS = ["onnxruntime", "numpy", "pillow", "opencv-contrib-python-headless"]

FILES = [
    ("https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx",
     os.path.join(MODELS, "isnet-general-use.onnx")),
]


def run(argv, **kw):
    print("+", " ".join(argv))
    subprocess.run(argv, check=True, **kw)


def main():
    if not os.path.exists(PY):
        run(["uv", "venv", "--python", "3.12", os.path.join(HERE, ".venv")])
    run(["uv", "pip", "install", "--python", PY] + WHEELS)
    os.makedirs(os.path.join(MODELS, "onnx"), exist_ok=True)
    # the two Hugging Face models, through the venv's own hub client
    run([PY, "-c",
         "from huggingface_hub import hf_hub_download as d;"
         f"d('JianyuanWang/skyseg','skyseg.onnx',local_dir=r'{MODELS}');"
         f"d('onnx-community/depth-anything-v2-small','onnx/model.onnx',local_dir=r'{MODELS}')"])
    for url, dest in FILES:
        if os.path.exists(dest):
            print("have", os.path.basename(dest))
            continue
        print("get", url)
        urllib.request.urlretrieve(url, dest)
    print("\nready — pack.py will now write sky/subject/depth maps")


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as e:
        sys.exit(f"setup failed at: {' '.join(e.cmd)}")
