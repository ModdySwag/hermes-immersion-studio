#!/usr/bin/env python3
"""
pack.py — turn any picture of a relief into the two packed textures the
bas-relief shader wants, plus a height map for the vertex extrusion.

    python3 packer/pack.py SOURCE.png --name demo --out assets/packs/demo

Output (all in --out):
    packed_01.webp   levels 5,4,3 packed into R,G,B   (= material.map)
    packed_02.webp   levels 2,1,0 packed into R,G,B   (= material.emissiveMap)
    height.png       8-bit height map for vertex displacement
    albedo.webp      the gained source colour, for the candle-relight pass
    depth.png        8-bit depth proxy (v1: low-frequency luminance + chisel)
    normal.png       tangent-space normal map (RGB, +G up)
    meta.json        size, aspect, depth, plate colour, relight maps

Pass --relight-only to add the three relight maps to a pack that already
exists (it reads height.png back and leaves packed_01/02 untouched).

The shader blends level0 -> level5 as the pointer's flow value rises, so the
six levels must ramp from "flat plate" (level0) to "full carving" (level5).

How the levels are made:
    height  = high-passed luminance (removes the big lighting gradient,
              keeps the chisel marks)
    normals = Sobel of the height field
    level_t = mix(plate, image, ramp(t)) * relight(t)
              ramp(t)   0 at t=0 (flat plate) -> 1 at t=5 (the source image)
              relight(t) applies the relief shading, strongest mid-ramp so
              level5 stays faithful to the source art
"""

import argparse
import json
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

PLATE_GREY = 0.54504  # the kit's flat plaster value (mode-matched)


def load_rgb(path):
    img = Image.open(path).convert("RGB")
    return np.asarray(img).astype(np.float32) / 255.0


def _box1d(a, r, axis):
    if r < 1:
        return a
    a = np.moveaxis(a, axis, -1)
    n = a.shape[-1]
    pad = np.pad(a, ((0, 0), (r, r)), mode="edge")
    cs = np.cumsum(pad, axis=-1, dtype=np.float32)
    cs = np.concatenate([np.zeros(cs.shape[:-1] + (1,), dtype=np.float32), cs], axis=-1)
    out = (cs[..., 2 * r + 1:] - cs[..., :-2 * r - 1]) / float(2 * r + 1)
    return np.moveaxis(out, -1, axis)


def gaussian(a, radius):
    """Separable blur (two box passes). PIL cannot blur 'F' mode images here."""
    r = max(1, int(round(radius * 0.75)))
    return _box1d(_box1d(_box1d(_box1d(a, r, 1), r, 0), r, 1), r, 0)


def sobel(h):
    """Return dh/dx, dh/dy with edge-clamped neighbours."""
    p = np.pad(h, 1, mode="edge")
    dx = (p[:-2, 2:] + 2 * p[1:-1, 2:] + p[2:, 2:]) - (p[:-2, :-2] + 2 * p[1:-1, :-2] + p[2:, :-2])
    dy = (p[2:, :-2] + 2 * p[2:, 1:-1] + p[2:, 2:]) - (p[:-2, :-2] + 2 * p[:-2, 1:-1] + p[:-2, 2:])
    return dx / 8.0, dy / 8.0


def normalise(a, lo_pct=1.0, hi_pct=99.0):
    lo, hi = np.percentile(a, [lo_pct, hi_pct])
    if hi - lo < 1e-6:
        return np.zeros_like(a)
    return np.clip((a - lo) / (hi - lo), 0.0, 1.0)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def build_levels(rgb, args):
    luma = rgb @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)

    # Height: keep the chisel detail, drop the photo's large-scale lighting.
    detail_radius = max(4.0, min(rgb.shape[:2]) * args.detail)
    height = normalise(luma - gaussian(luma, detail_radius) + 0.5, 0.5, 99.5)

    # Plate colour: the most common luminance in the picture. A relief sits on
    # a large flat background, so the histogram mode finds it even when the
    # edges are dark (baked renders often vignette to black). Fall back to the
    # border median when the image has no dominant tone.
    ring = max(2, int(min(rgb.shape[:2]) * 0.04))
    border = np.concatenate([
        luma[:ring].ravel(), luma[-ring:].ravel(),
        luma[:, :ring].ravel(), luma[:, -ring:].ravel(),
    ])
    hist, edges = np.histogram(luma, bins=64, range=(0.0, 1.0))
    mode_share = hist.max() / float(luma.size)
    if mode_share >= 0.03:
        b = int(hist.argmax())
        lo, hi = edges[b], edges[b + 1]
        plate = float(luma[(luma >= lo) & (luma <= hi)].mean())
    else:
        plate = float(np.median(border))
    if args.plate >= 0:
        plate = args.plate

    # Brightness normalisation: the packed level0 *is* the flat plate, so it
    # must equal the grey the page's background uses or the first step of the
    # ramp jumps. Map the artwork's own background onto PLATE_GREY.
    m = float(luma.mean())
    if args.gain > 0:
        gain = args.gain
    else:
        gain = PLATE_GREY / max(plate, 1e-3)
    gain = max(0.25, min(2.0, gain))
    art = np.clip(rgb * gain, 0.0, 1.0)
    plate_out = float(np.clip(plate * gain, 0.0, 1.0))

    # Contrast around the plate: a photo of plaster is mostly flat, and the
    # shader's 0.6/0.4 lift squeezes it further. Expanding around the plate
    # value keeps the background identical while deepening the carving.
    if args.contrast != 1.0:
        art = np.clip(plate_out + (art - plate_out) * args.contrast, 0.0, 1.0)

    # Relight from the height field. Light from upper-left, like the source.
    dx, dy = sobel(height)
    k = args.relief / max(rgb.shape[:2]) * 1024.0
    nx = -dx * k
    ny = -dy * k
    nz = np.ones_like(nx)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    nx, ny, nz = nx * inv, ny * inv, nz * inv

    L = np.array([-0.42, -0.55, 0.72], dtype=np.float32)
    L = L / np.linalg.norm(L)
    lambert = nx * L[0] + ny * L[1] + nz * L[2]
    shade = np.clip(lambert / L[2], 0.0, 2.0)  # 1.0 on a flat plate

    levels = []
    for i in range(6):
        t = i / 5.0
        # The reference bakes do most of their travel in the first step:
        # level1 is already ~2/3 of the way to the full carving. A fast-start
        # ramp reproduces that pop; ease=1 is a plain linear fade.
        ramp = t ** (1.0 / max(args.ease, 0.05))
        # Shading peaks mid-ramp so level5 stays close to the source image.
        w = float(np.sin(np.pi * min(1.0, t * 1.15))) * args.shade
        lit = (1.0 + (shade - 1.0) * w)[..., None]
        # plate_out, not the raw source border: level0 must equal the page's
        # flat-plate grey or the first ramp step jumps.
        level = (plate_out + (art - plate_out) * ramp) * lit
        levels.append(np.clip(level, 0.0, 1.0))

    return levels, height, plate_out, gain, art


def build_relight(rgb, height, args):
    """Depth + tangent-space normals for the candle-relight pass.

    The packer has no monocular depth model, so depth v1 is a low-frequency
    luminance proxy blended with the chisel height: the photograph's large
    shading supplies the object's volume, the high-pass height keeps the tool
    marks. A real depth source can replace this field without touching the
    shader (the maps keep the same names and ranges).
    """
    luma = rgb @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    low_r = max(6.0, min(rgb.shape[:2]) * args.relight_scale)
    low = normalise(gaussian(luma, low_r), 0.5, 99.5)
    depth = np.clip(0.72 * low + 0.28 * height, 0.0, 1.0)

    dx, dy = sobel(depth)
    # Per-axis scale: u spans width texels, v spans height texels, so a slope
    # measured per pixel has to be re-expressed per texture unit.
    kx = args.normal_strength * rgb.shape[1] / 512.0
    ky = args.normal_strength * rgb.shape[0] / 512.0
    nx = -dx * kx
    # Image rows run down; +G in a tangent-space normal map points up.
    ny = dy * ky
    nz = np.ones_like(nx)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    normal = np.stack([nx * inv, ny * inv, nz * inv], axis=-1) * 0.5 + 0.5
    return depth, normal


def add_relight_maps(albedo_rgb, height, out, args, meta):
    """Write albedo/depth/normal and record them in the pack's meta."""
    depth, normal = build_relight(albedo_rgb, height, args)
    save_img(albedo_rgb, os.path.join(out, "albedo.webp"), args.quality)
    depth_u8 = np.clip(depth * 255.0 + 0.5, 0, 255).astype(np.uint8)
    Image.fromarray(depth_u8, mode="L").save(os.path.join(out, "depth.png"))
    save_img(normal, os.path.join(out, "normal.png"), args.quality)
    meta["albedo"] = "albedo.webp"
    meta["depthmap"] = "depth.png"
    meta["normalmap"] = "normal.png"
    meta["relight"] = {
        "version": 1,
        "depth": "depth.png",
        "normal": "normal.png",
        "albedo": "albedo.webp",
        "normalStrength": args.normal_strength,
    }
    return meta


def add_seg_maps(rgb, out, meta):
    """Write sky/subject/depth maps with the local ONNX pass, when it is set up.

    The models and their venv are optional: without them the pack is still a
    pack, and the sky/background/depth masks fall back to frame heuristics.
    """
    here = os.path.dirname(os.path.abspath(__file__))
    py = os.path.join(here, ".venv", "Scripts", "python.exe")
    seg = os.path.join(here, "seg.py")
    if not (os.path.isfile(py) and os.path.isfile(seg)):
        print("  seg: skipped (packer/.venv or packer/seg.py missing)")
        return meta
    import subprocess, tempfile, shutil
    tmp = tempfile.mkdtemp(prefix="seg-", dir=out)
    try:
        src = os.path.join(tmp, "src.png")
        Image.fromarray((np.clip(rgb, 0.0, 1.0) * 255.0 + 0.5).astype(np.uint8)).save(src)
        r = subprocess.run(
            [py, seg, src, "--outdir", os.path.join(tmp, "m")],
            capture_output=True, text=True, timeout=180,
        )
        if r.returncode != 0:
            print("  seg failed: " + (r.stderr or r.stdout).strip().splitlines()[-1][:160])
            return meta
        for key, src_name in (("sky", "sky.png"), ("subject", "subject.png"), ("depthseg", "depth.png")):
            shutil.move(os.path.join(tmp, "m", "src", src_name), os.path.join(out, key + ".png"))
            meta[key] = key + ".png"
        print("  seg maps: sky.png subject.png depth-seg.png")
    except Exception as e:  # noqa: BLE001 - a timeout must not lose the pack
        print(f"  seg failed: {e}")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return meta


def pack16(r, g, b):
    return np.stack([r, g, b], axis=-1)


def save_img(a, path, webp_quality):
    # PIL wants C-contiguous uint8; float arrays arrive as non-contiguous slices.
    arr = np.ascontiguousarray(np.clip(a * 255.0 + 0.5, 0, 255).astype(np.uint8))
    im = Image.fromarray(arr)
    if path.lower().endswith(".webp"):
        im.save(path, "WEBP", quality=webp_quality, method=6)
    else:
        im.save(path)


def main():
    ap = argparse.ArgumentParser(description="Pack an image into bas-relief bake textures.")
    ap.add_argument("source")
    ap.add_argument("--name", default=None, help="pack name (default: source stem)")
    ap.add_argument("--out", default=None, help="output dir (default: assets/packs/<name>)")
    ap.add_argument("--inset", type=float, default=0.0, help="crop this fraction off every edge (kills a plaque frame)")
    ap.add_argument("--crop", default=None, help="explicit crop as x0,y0,x1,y1 fractions")
    ap.add_argument("--relief", type=float, default=2.4, help="normal strength (higher = deeper carving)")
    ap.add_argument("--shade", type=float, default=0.55, help="how much of the relight to mix in")
    ap.add_argument("--ease", type=float, default=3.3, help="ramp shape: 1 = linear fade, 3-4 = reference-like early pop")
    ap.add_argument("--contrast", type=float, default=1.6, help="expand the art around the plate value; 1 = untouched")
    ap.add_argument("--detail", type=float, default=0.03, help="high-pass radius as a fraction of the shortest side")
    ap.add_argument("--plate", type=float, default=-1.0, help="flat-plate grey 0..1 of the SOURCE (default: artwork border median)")
    ap.add_argument("--gain", type=float, default=0.0, help="manual brightness gain; 0 = auto (map border onto the page plate)")
    ap.add_argument("--quality", type=int, default=92, help="webp quality")
    ap.add_argument("--png", action="store_true", help="write PNG instead of WebP")
    ap.add_argument("--preview", action="store_true", help="write levels.png contact sheet")
    # Relight maps: albedo.webp + depth.png + normal.png for candle-relight.
    # --relight-only adds them to an existing pack without rewriting its levels.
    ap.add_argument("--relight-only", action="store_true", help="add albedo/depth/normal to an existing pack only")
    ap.add_argument("--relight-scale", type=float, default=0.06, help="depth low-pass radius as a fraction of the shortest side")
    ap.add_argument("--normal-strength", type=float, default=3.0, help="normal map bump strength (1 = subtle, 5 = strong)")
    ap.add_argument("--no-seg", action="store_true", help="skip the sky/subject/depth segmentation pass")
    args = ap.parse_args()

    name = args.name or os.path.splitext(os.path.basename(args.source))[0]
    out = args.out or os.path.join("assets", "packs", name)
    os.makedirs(out, exist_ok=True)

    rgb = load_rgb(args.source)
    h, w = rgb.shape[:2]

    if args.crop:
        x0, y0, x1, y1 = [float(v) for v in args.crop.split(",")]
        rgb = rgb[int(y0 * h):int(y1 * h), int(x0 * w):int(x1 * w)]
    elif args.inset > 0:
        i = int(min(h, w) * args.inset)
        rgb = rgb[i:h - i, i:w - i]

    if args.relight_only:
        meta_path = os.path.join(out, "meta.json")
        with open(meta_path, encoding="utf-8") as f:
            meta = json.load(f)
        height_file = os.path.join(out, meta.get("heightmap") or "height.png")
        height = np.asarray(Image.open(height_file).convert("L")).astype(np.float32) / 255.0
        if height.shape != rgb.shape[:2]:
            raise SystemExit(f"height {height.shape[:2]} does not match cropped source {rgb.shape[:2]}")
        gain = float(meta.get("gain") or 1.0)
        albedo = np.clip(rgb * gain, 0.0, 1.0)
        add_relight_maps(albedo, height, out, args, meta)
        with open(meta_path, "w", encoding="utf-8") as f:
            json.dump(meta, f, indent=2)
        print(f"{out}")
        print(f"  relight maps from {w}x{h} source, gain {gain:.3f}  depth.png normal.png albedo.webp")
        return

    h, w = rgb.shape[:2]
    levels, height, plate, gain, art = build_levels(rgb, args)

    ext = "png" if args.png else "webp"
    # Each channel holds one greyscale level; the packed format is monochrome
    # by design (the shader outputs vec3(o) from the level ramp).
    levels_g = [lv.mean(axis=-1) for lv in levels]
    packed01 = pack16(levels_g[5], levels_g[4], levels_g[3])  # R=5 G=4 B=3
    packed02 = pack16(levels_g[2], levels_g[1], levels_g[0])  # R=2 G=1 B=0

    save_img(packed01, os.path.join(out, f"packed_01.{ext}"), args.quality)
    save_img(packed02, os.path.join(out, f"packed_02.{ext}"), args.quality)

    height_u8 = np.clip(height * 255.0 + 0.5, 0, 255).astype(np.uint8)
    Image.fromarray(height_u8, mode="L").save(os.path.join(out, "height.png"))

    meta = {
        "name": name,
        "width": w,
        "height": h,
        "aspect": round(w / h, 6),
        "plate": round(plate, 5),
        "depth": args.relief,
        "source": os.path.basename(args.source),
        "gain": round(gain, 4),
        "packed01": f"packed_01.{ext}",
        "packed02": f"packed_02.{ext}",
        "heightmap": "height.png",
    }
    add_relight_maps(art, height, out, args, meta)
    if not args.no_seg:
        add_seg_maps(art, out, meta)
    with open(os.path.join(out, "meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)

    if args.preview:
        tiles = []
        for lv in levels:
            arr = np.clip(lv * 255.0 + 0.5, 0, 255).astype(np.uint8)
            tiles.append(Image.fromarray(arr, mode="RGB").resize((w // 4, h // 4)))
        sheet = Image.new("RGB", (w // 4 * 6, h // 4))
        for i, t in enumerate(tiles):
            sheet.paste(t, (i * (w // 4), 0))
        sheet.save(os.path.join(out, "levels.png"))

    print(f"{out}")
    print(f"  source {w}x{h}  plate {plate:.3f}  gain {gain:.3f}")
    for i in range(6):
        print(f"  level{i}: mean {levels[i].mean():.3f}  min {levels[i].min():.3f}  max {levels[i].max():.3f}")


if __name__ == "__main__":
    main()
