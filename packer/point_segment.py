#!/usr/bin/env python
"""point_segment.py <image> <x> <y> --out subject.png [--label 1|0]

Single-click point-prompted subject segmentation with MobileSAM (ViT-T) exported to
ONNX Runtime. Writes an 8-bit white-on-black PNG mask at the input image's exact size.

  x, y are relative coordinates in 0..1 of the image (0,0 = top-left).

  --label 1  (default) the click is ON the subject -> mask = the subject
  --label 0            the click is a BACKGROUND   -> mask = the surround

Prompt contract follows the MobileSAM repo's SamPredictor:
  * longest side resized to 1024 (PIL bilinear), SAM pixel mean/std, zero-padded
    bottom-right to 1024x1024;
  * prompt coordinates scaled by the same factors, one extra padding point (label -1);
  * single-mask (box) prompts give mask 0, multimask point prompts give masks 1..3,
    exactly as SamPredictor does; logits > 0 are kept.

Mask choice is not plain argmax(IoU): on a low-contrast subject inside a large uniform
surround SAM's highest-IoU answer is often the whole scene (panel, wall, sky). So for
--label 1 the chooser drops scene-scale candidates (coverage > SCENE) when a smaller
near-equal-scoring one exists, then runs one refinement pass with the chosen mask fed
back through mask_input (has_mask_input=1) and re-chooses. For --label 0 the scene-scale
answer is the right one, so no such preference is applied.

Weights: https://huggingface.co/moonbox-dev/MobileSAM-ONNX (Apache-2.0), derived from
ChaoningZhang/MobileSAM (Apache-2.0). Needs encoder.onnx + decoder.onnx in --weights.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image

MEAN = np.array([123.675, 116.28, 103.53], np.float32)[:, None, None]
STD = np.array([58.395, 57.12, 57.375], np.float32)[:, None, None]
LONG = 1024
SCENE = 0.75   # coverage above which a foreground mask counts as "the scene"
TOL = 0.15     # score a smaller alternative may lose and still be preferred
KEEP = 0.02    # refinement must not score worse than this below the raw pick


def _scale(h: int, w: int) -> tuple[int, int]:
    s = LONG / max(h, w)
    return int(h * s + 0.5), int(w * s + 0.5)


class MobileSAM:
    def __init__(self, weights: Path, threads: int = 0):
        so = ort.SessionOptions()
        so.log_severity_level = 3
        if threads:
            so.intra_op_num_threads = threads
        self.s, self.t = {}, {}
        for name in ("encoder", "decoder"):
            p = weights / f"{name}.onnx"
            if not p.is_file():
                raise SystemExit(f"missing weight file: {p}")
            t0 = time.perf_counter()
            self.s[name] = ort.InferenceSession(str(p), so, providers=["CPUExecutionProvider"])
            self.t[f"load_{name}_s"] = round(time.perf_counter() - t0, 3)

    def embed(self, rgb: np.ndarray) -> tuple[np.ndarray, tuple[int, int]]:
        h, w = rgb.shape[:2]
        nh, nw = _scale(h, w)
        x = np.asarray(Image.fromarray(rgb).resize((nw, nh), Image.BILINEAR), np.float32).transpose(2, 0, 1)
        x = (x - MEAN) / STD
        x = np.pad(x, ((0, 0), (0, LONG - nh), (0, LONG - nw)))[None].astype(np.float32)
        t0 = time.perf_counter()
        emb = self.s["encoder"].run(None, {"image": x})[0]
        self.t["encoder_s"] = round(time.perf_counter() - t0, 3)
        return emb, (h, w)

    def run(self, emb: np.ndarray, size: tuple[int, int], pts: list[tuple[float, float]],
            labels: list[int], mask_input: np.ndarray | None = None) -> tuple[np.ndarray, np.ndarray]:
        """pts in ORIGINAL pixel coords -> (bool masks [N,h,w] at original size, iou scores [N])."""
        h, w = size
        nh, nw = _scale(h, w)
        sc = np.array([nw / w, nh / h], np.float32)
        c = np.concatenate([np.asarray(pts, np.float32) * sc, np.zeros((1, 2), np.float32)])  # + padding point
        mi = np.zeros((1, 1, 256, 256), np.float32) if mask_input is None else mask_input.astype(np.float32)
        t0 = time.perf_counter()
        out = self.s["decoder"].run(None, {
            "image_embeddings": emb,
            "point_coords": c[None].astype(np.float32),
            "point_labels": np.asarray(labels + [-1], np.float32)[None],
            "mask_input": mi,
            "has_mask_input": np.full(1, 0.0 if mask_input is None else 1.0, np.float32),
            "orig_im_size": np.asarray(size, np.float32),
        })
        self.t["decoder_s"] = round(self.t.get("decoder_s", 0.0) + time.perf_counter() - t0, 3)
        masks, scores = out[0][0] > 0, out[1][0]
        if masks.shape[-2:] != (h, w):  # defensive: re-fit to the exact size
            masks = np.stack([np.asarray(Image.fromarray(m.astype(np.uint8) * 255).resize((w, h), Image.NEAREST),
                                         bool) for m in masks])
        return masks, scores


def _lowres(mask: np.ndarray) -> np.ndarray:
    """Binary mask -> 256x256 mask_input in logit-ish [-2, 2]."""
    lr = np.asarray(Image.fromarray(mask.astype(np.uint8) * 255).resize((256, 256), Image.BILINEAR), np.float32)
    return ((lr / 255.0) * 4.0 - 2.0)[None, None]


def clean_mask(mask: np.ndarray, fill: bool = True) -> np.ndarray:
    """Close the stipple, drop specks, smooth -- a mask, not a spray of dots.

    fill=True also fills enclosed holes. That is right for a subject mask, but wrong for a
    background mask, where the subject *is* the hole.
    """
    import cv2
    m = mask.astype(np.uint8)
    k = max(3, (max(m.shape) // 220) | 1)
    el = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, el)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(m)
    floor = max(64, int(0.010 * m.sum()))
    keep = [i for i in range(1, n) if stats[i, cv2.CC_STAT_AREA] >= floor]
    m = np.isin(lab, keep).astype(np.uint8)
    if fill:
        cnt, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        m = np.zeros_like(m)
        cv2.drawContours(m, cnt, -1, 1, -1)                   # holes filled
    m = (cv2.medianBlur(m * 255, 5) > 0).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, el)
    return m.astype(bool)


def pick(masks: np.ndarray, scores: np.ndarray, label: int, point: tuple[int, int]) -> tuple[int, dict]:
    cov = masks.reshape(len(masks), -1).mean(1)
    py, px = point
    has_pt = np.array([m[py, px] for m in masks])
    order = [int(i) for i in np.argsort(-scores)]
    info = {"scores": [round(float(s), 4) for s in scores], "coverage": [round(float(c), 4) for c in cov],
            "context_guard": False, "leak_guard": False}
    best = order[0]
    if label == 1 and cov[best] > SCENE:                      # subject, not the scene
        alt = [i for i in order if cov[i] <= SCENE and scores[i] >= scores[best] - TOL]
        if alt:
            best, info["context_guard"] = alt[0], True
    if cov[best] > 0.985:                                     # never hand back the whole frame
        alt = [i for i in order if cov[i] < 0.95]
        if alt:
            best, info["leak_guard"] = alt[0], True
    if not has_pt[best]:                                      # a mask that misses the click is useless
        ok = [i for i in order if has_pt[i]]
        if ok:
            best, info["rescued"] = ok[0], True
    info["chosen"] = best
    return best, info


def main() -> int:
    ap = argparse.ArgumentParser(description="Single-click MobileSAM point segmentation -> PNG mask.")
    ap.add_argument("image")
    ap.add_argument("x", type=float, help="relative x in 0..1")
    ap.add_argument("y", type=float, help="relative y in 0..1")
    ap.add_argument("--out", required=True)
    ap.add_argument("--label", type=int, default=1, choices=(0, 1),
                    help="1 = click is on the subject (default), 0 = click is background")
    ap.add_argument("--weights", default=str(Path(__file__).resolve().parent / "weights"))
    ap.add_argument("--threads", type=int, default=0)
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--raw", action="store_true", help="skip mask cleanup")
    a = ap.parse_args()

    t_all = time.perf_counter()
    rgb = np.asarray(Image.open(a.image).convert("RGB"))
    h, w = rgb.shape[:2]
    if not (0.0 <= a.x <= 1.0 and 0.0 <= a.y <= 1.0):
        raise SystemExit("x and y must be in 0..1")
    px, py = int(round(a.x * (w - 1))), int(round(a.y * (h - 1)))

    sam = MobileSAM(Path(a.weights), a.threads)
    emb, size = sam.embed(rgb)
    masks, scores = sam.run(emb, size, [(px, py)], [a.label])
    pm, ps = masks[1:], scores[1:]                            # point masks are 1..
    k, info = pick(pm, ps, a.label, (py, px))
    m, sc = pm[k], ps[k]

    if a.label == 1:                                          # one refinement pass
        m2, s2 = sam.run(emb, size, [(px, py)], [a.label], mask_input=_lowres(m))
        k2, info2 = pick(m2[1:], s2[1:], a.label, (py, px))
        if m2[1 + k2].mean() <= SCENE:                        # refinement kept subject scale
            m, sc, k, info = m2[1 + k2], s2[1 + k2], k2, {**info2, "refined": True,
                                                          "raw_scores": info["scores"],
                                                          "raw_coverage": info["coverage"]}
    cov = float(m.mean())
    if a.label == 1 and cov > SCENE:                          # refine collapsed back to the scene
        alt = sorted((i for i in range(3) if pm[i].mean() <= SCENE), key=lambda i: -ps[i])
        if alt:
            m, sc, k, info = pm[alt[0]], ps[alt[0]], int(alt[0]), {**info, "refined": False, "fallback": "raw"}
            cov = float(m.mean())

    if not a.raw:                                             # de-stipple before writing
        t0 = time.perf_counter()
        m = clean_mask(m, fill=(a.label == 1))
        info["cleaned"] = True
        info["clean_s"] = round(time.perf_counter() - t0, 3)
        cov = float(m.mean())
        if not m[py, px]:                                     # cleanup must not eat the click
            m[py, px] = True
            cov = float(m.mean())
            info["reclicked"] = True

    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(m.astype(np.uint8) * 255, "L").save(out, optimize=True)

    stats = {
        "image": str(a.image), "size": [h, w], "point": [round(a.x, 5), round(a.y, 5)],
        "point_px": [px, py], "label": a.label, "out": str(out),
        "mask_at_point": int(m[py, px]), "coverage": round(cov, 5), "score": round(float(sc), 4),
        **info, **sam.t, "total_s": round(time.perf_counter() - t_all, 3),
    }
    print(json.dumps(stats) if a.json else
          f"wrote {out} ({w}x{h}) mask@point={stats['mask_at_point']} "
          f"coverage={cov:.4f} score={sc:.3f} {stats['total_s']:.2f}s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
