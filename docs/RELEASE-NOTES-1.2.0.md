# 1.2.0 — Pick the subject

A dropped photo now asks one thing: click the subject.

## Added

- **Point-prompted subject masks.** The packer's drop flow opens the photo and
  takes one click; a local MobileSAM pass (Apache-2.0, ONNX CPU, ~1–2 s) writes
  `subject.png` into the pack. Background masks follow it, inverted. Esc keeps
  the automatic saliency map.
- `POST /segment` and `packer/point_segment.py`; the weights are fetched by
  `packer/seg-setup.py` and gitignored.
- A sweep leg drives the endpoint and asserts the clicked pixel is inside the
  returned mask and the mask is a real region, not the whole frame.

## Honest limits

- On pale-on-pale plaster the click returns the medallion around the bird, not a
  bird silhouette; a dark backdrop is what separates cleanly.
- A plain-plaster background click returns the plaque with the bird in it — the
  two share a tone.
- ~1.1 s encode plus ~0.15 s decode per click on this CPU.

## Gates

grade 105/105, sweep 53/53, effects 24/24, HUD 12/12, registry in sync, axe
clean at 1440 and 390.
