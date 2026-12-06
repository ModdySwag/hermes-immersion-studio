#!/usr/bin/env python3
"""
Build-time photo mask generator (local, offline, ONNX CPU).

For each input photo writes three full-resolution 8-bit PNGs:
    <name>/sky.png      white = sky
    <name>/subject.png  white = subject / foreground  (black = surround)
    <name>/depth.png    white = near, black = far (monotonic far -> near)

Models (all local files, no cloud calls at runtime):
    models/skyseg.onnx              sky segmentation, 320x320, MIT
    models/isnet-general-use.onnx   salient object, 1024x1024, Apache-2.0 (U-2-Net/DIS)
    models/onnx/model.onnx          Depth Anything V2 small, dynamic size, Apache-2.0

All networks run at their native working resolution; probabilities are then
refined with an edge-aware guided filter and resampled to the photo's own size,
so the PNGs always match the input dimensions exactly.

Usage:
    python photo_maps.py IMG [IMG ...] --outdir out
"""
from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort
from PIL import Image

Image.MAX_IMAGE_PIXELS = None

HERE = Path(__file__).resolve().parent
WORK_LONG_SIDE = 1024          # working resolution for every network
SKY_NATIVE = 320
SUBJECT_NATIVE = 1024
DEPTH_MULTIPLE = 14
SUBJECT_MIN_COVERAGE = 0.02    # below this the saliency net found no subject

IMAGENET_MEAN = np.array([0.485, 0.456, 0.406], np.float32)
IMAGENET_STD = np.array([0.229, 0.224, 0.225], np.float32)


def session(path: Path) -> ort.InferenceSession:
    so = ort.SessionOptions()
    so.intra_op_num_threads = 0           # let ORT use all cores
    so.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    return ort.InferenceSession(str(path), so, providers=["CPUExecutionProvider"])


def fit_long_side(w: int, h: int, long_side: int) -> tuple[int, int]:
    s = long_side / max(w, h)
    return max(1, round(w * s)), max(1, round(h * s))


def to_tensor(rgb_u8: np.ndarray, size: tuple[int, int], mean, std) -> np.ndarray:
    """HWC uint8 RGB -> NCHW float32 normalised at the requested size."""
    x = cv2.resize(rgb_u8, size, interpolation=cv2.INTER_AREA if size[0] < rgb_u8.shape[1] else cv2.INTER_CUBIC)
    x = x.astype(np.float32) / 255.0
    x = (x - mean) / std
    return x.transpose(2, 0, 1)[None]


def guided_refine(prob: np.ndarray, guide_rgb: np.ndarray, radius: int = 12, eps: float = 1e-2) -> np.ndarray:
    """Edge-aware smoothing so the probability snaps to the photo's own edges."""
    g = cv2.cvtColor(guide_rgb, cv2.COLOR_RGB2BGR).astype(np.float32) / 255.0
    p = prob.astype(np.float32)
    return cv2.ximgproc.guidedFilter(g, p, radius, eps)


def upscale(prob: np.ndarray, size: tuple[int, int], guide_rgb: np.ndarray) -> np.ndarray:
    """Linear upsample + guided refine at target size, clipped to 0..1."""
    p = cv2.resize(prob.astype(np.float32), size, interpolation=cv2.INTER_LINEAR)
    if min(size) >= 64:
        p = guided_refine(p, guide_rgb, radius=5, eps=4e-3)
    return np.clip(p, 0.0, 1.0)


def save_png(mask: np.ndarray, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(path), np.round(mask * 255.0).astype(np.uint8))


def percentile_norm(x: np.ndarray, lo: float = 1.0, hi: float = 99.0) -> np.ndarray:
    a, b = np.percentile(x, [lo, hi])
    if b - a < 1e-6:
        a, b = float(x.min()), float(x.max()) + 1e-6
    return np.clip((x - a) / (b - a), 0.0, 1.0)


def process(path: Path, outdir: Path, models: dict) -> dict:
    t_all = time.perf_counter()
    rgb = np.asarray(Image.open(path).convert("RGB"))
    H, W = rgb.shape[:2]
    ww, wh = fit_long_side(W, H, WORK_LONG_SIDE)

    timings: dict[str, float] = {}

    # ---- sky -------------------------------------------------------------
    t = time.perf_counter()
    out = models["sky"].run(None, {models["sky"].get_inputs()[0].name:
                                   to_tensor(rgb, (SKY_NATIVE, SKY_NATIVE), IMAGENET_MEAN, IMAGENET_STD)})[0]
    sky_w = out[0, 0].astype(np.float32)                  # already sigmoid-activated
    timings["sky_s"] = time.perf_counter() - t

    # ---- subject ---------------------------------------------------------
    t = time.perf_counter()
    out = models["subject"].run(None, {models["subject"].get_inputs()[0].name:
                                       to_tensor(rgb, (SUBJECT_NATIVE, SUBJECT_NATIVE),
                                                 np.array([0.5, 0.5, 0.5], np.float32), np.array([1.0, 1.0, 1.0], np.float32))})[0]
    subj_w = np.clip(out[0, 0].astype(np.float32), 0.0, 1.0)   # model ends in sigmoid
    timings["subject_s"] = time.perf_counter() - t

    # ---- depth -----------------------------------------------------------
    dw, dh = (max(DEPTH_MULTIPLE, round(ww / DEPTH_MULTIPLE) * DEPTH_MULTIPLE),
              max(DEPTH_MULTIPLE, round(wh / DEPTH_MULTIPLE) * DEPTH_MULTIPLE))
    t = time.perf_counter()
    out = models["depth"].run(None, {models["depth"].get_inputs()[0].name:
                                     to_tensor(rgb, (dw, dh), IMAGENET_MEAN, IMAGENET_STD)})[0]
    depth_w = out[0, :dh, :dw].astype(np.float32)          # relative inverse depth: high = near
    timings["depth_s"] = time.perf_counter() - t

    # ---- resample every map to the photo's own resolution ----------------
    t = time.perf_counter()
    guide_small = cv2.resize(rgb, (ww, wh), interpolation=cv2.INTER_AREA)

    sky_small = cv2.resize(sky_w, (ww, wh), interpolation=cv2.INTER_LINEAR)
    sky_small = np.clip(guided_refine(sky_small, guide_small, radius=8, eps=1.5e-2), 0.0, 1.0)

    subj_small = cv2.resize(subj_w, (ww, wh), interpolation=cv2.INTER_LINEAR)
    subj_small = np.clip(guided_refine(subj_small, guide_small, radius=6, eps=8e-3), 0.0, 1.0)

    depth_small = cv2.resize(depth_w, (ww, wh), interpolation=cv2.INTER_CUBIC)
    depth_small = guided_refine(depth_small, guide_small, radius=6, eps=1e-2)
    depth_small = percentile_norm(depth_small)
    # sky is the far plane: pull it down so clouds cannot come out "near"
    depth_small = depth_small * (1.0 - 0.85 * sky_small)

    sky = upscale(sky_small, (W, H), rgb)
    subj = upscale(subj_small, (W, H), rgb)
    depth = upscale(depth_small, (W, H), rgb)
    depth[sky > 0.6] *= (1.0 - 0.85 * sky[sky > 0.6])     # re-apply after upscale
    timings["resample_s"] = time.perf_counter() - t

    coverage = float((subj > 0.5).mean())
    subject_mode = "saliency"
    if coverage < SUBJECT_MIN_COVERAGE:                   # plain landscape: no salient object
        subj = np.clip(1.0 - sky, 0.0, 1.0)
        subject_mode = "sky-derived-foreground"
        coverage = float((subj > 0.5).mean())

    save_png(sky, outdir / "sky.png")
    save_png(subj, outdir / "subject.png")
    save_png(depth, outdir / "depth.png")

    timings["total_s"] = time.perf_counter() - t_all
    return {"image": str(path), "width": W, "height": H, "subject_mode": subject_mode,
            "subject_coverage": coverage, "timings": timings,
            "outputs": {k: str(outdir / f"{k}.png") for k in ("sky", "subject", "depth")}}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("images", nargs="+")
    ap.add_argument("--outdir", default="out")
    ap.add_argument("--models", default=str(HERE / "models"))
    args = ap.parse_args()

    mdir = Path(args.models)
    models = {"sky": session(mdir / "skyseg.onnx"),
              "subject": session(mdir / "isnet-general-use.onnx"),
              "depth": session(mdir / "onnx" / "model.onnx")}

    report = []
    for img in args.images:
        p = Path(img)
        rec = process(p, Path(args.outdir) / p.stem, models)
        print(json.dumps({k: rec[k] for k in ("image", "subject_mode", "subject_coverage", "timings")}))
        report.append(rec)
    Path(args.outdir).mkdir(parents=True, exist_ok=True)
    (Path(args.outdir) / "report.json").write_text(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
