"""Extract a subject from a green screen or a solid RGB backdrop."""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, find_objects, label


RIM_WIDTH = 4


def srgb_to_linear(rgb):
    return np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)


def linear_to_srgb(rgb):
    rgb = np.clip(rgb, 0, 1)
    return np.where(rgb <= 0.0031308, 12.92 * rgb, 1.055 * rgb ** (1 / 2.4) - 0.055)


def parse_rgb(value):
    try:
        rgb = tuple(int(channel) for channel in value.split(","))
        if len(rgb) == 3 and all(0 <= channel <= 255 for channel in rgb):
            return rgb
    except ValueError:
        pass
    raise argparse.ArgumentTypeError("expected R,G,B with channels in 0..255")


def refine_rim_coverage(matte, visible, rim, solid, color_delta):
    # A detached detail can have a different color and no interior of its own.
    components, _ = label(visible, structure=np.ones((3, 3), dtype=bool))
    for component_id, box in enumerate(find_objects(components), start=1):
        component = components[box] == component_id
        solid_pixels = solid[box] & component
        if not solid_pixels.any():
            continue
        references = solid_pixels & ~rim[box]
        if not references.any():
            references = solid_pixels
        edge = rim[box] & component & ~references
        if not edge.any():
            continue

        nearest = distance_transform_edt(~references, return_distances=False, return_indices=True)
        delta = color_delta[box]
        ref_delta = delta[nearest[0][edge], nearest[1][edge]]
        projection = np.einsum("ij,ij->i", delta[edge], ref_delta)
        projection /= np.maximum(np.einsum("ij,ij->i", ref_delta, ref_delta), 1e-10)
        matte[box][edge] = np.clip(projection, 0, 1)


def extract(image, mode, wrap_rgb, wrap_strength):
    rgba = np.asarray(image, dtype=np.float32) / 255
    rgb = srgb_to_linear(rgba[..., :3])
    source_alpha = rgba[..., 3]
    border = np.concatenate((rgba[0], rgba[-1], rgba[:, 0], rgba[:, -1]))
    visible_border = border[border[:, 3] > 0, :3]
    background = np.median(srgb_to_linear(visible_border), axis=0) if len(visible_border) else np.zeros(3)
    bg_green = background[1] - max(background[0], background[2])
    if mode == "auto":
        mode = "green" if bg_green > srgb_to_linear(35 / 255) else "flat"

    color_delta = rgb - background
    distance = np.linalg.norm(color_delta, axis=2)
    matte = np.clip((distance - srgb_to_linear(12 / 255)) / srgb_to_linear(44 / 255), 0, 1)
    if mode == "green" and bg_green > 0:
        green = rgb[..., 1] - np.maximum(rgb[..., 0], rgb[..., 2])
        chroma = np.clip((1 - green / bg_green - 0.06) / 0.44, 0, 1)
        matte = np.minimum(matte, chroma)

    # Use the nearest solid subject pixel to estimate partial coverage on the rim.
    visible = (matte > 0) & (source_alpha > 0)
    inside_distance = distance_transform_edt(np.pad(visible, 1))[1:-1, 1:-1]
    rim = visible & (inside_distance <= RIM_WIDTH)
    solid = (matte == 1) & (source_alpha == 1)
    refine_rim_coverage(matte, visible, rim, solid, color_delta)

    alpha = matte * source_alpha
    edge = rim & (alpha > 0)
    color = rgb.copy()
    color[edge] = background + color_delta[edge] / matte[edge, None]
    if mode == "green":
        red_blue = np.maximum(color[edge, 0], color[edge, 2])
        color[edge, 1] = np.minimum(color[edge, 1], red_blue + srgb_to_linear(8 / 255))
    weight = wrap_strength * (RIM_WIDTH + 1 - inside_distance[edge]) / RIM_WIDTH
    color[edge] = color[edge] * (1 - weight[:, None]) + srgb_to_linear(np.array(wrap_rgb) / 255) * weight[:, None]

    result = np.concatenate((linear_to_srgb(color) * 255, (alpha * 255)[..., None]), axis=2)
    result = np.rint(result).astype(np.uint8)
    result[result[..., 3] == 0, :3] = 0
    stats = {
        "mode": mode,
        "background_rgb": np.rint(linear_to_srgb(background) * 255).astype(int).tolist(),
        "width": image.width,
        "height": image.height,
        "transparent_pixels": int(np.count_nonzero(result[..., 3] == 0)),
        "partial_pixels": int(np.count_nonzero((result[..., 3] > 0) & (result[..., 3] < 255))),
        "rim_pixels": int(np.count_nonzero(edge)),
    }
    return Image.fromarray(result), stats


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True, help="input image")
    parser.add_argument("--out", type=Path, required=True, help="output RGBA PNG")
    parser.add_argument("--bg-mode", choices=("auto", "green", "flat"), default="auto")
    parser.add_argument("--edge-wrap-rgb", type=parse_rgb, default=(28, 35, 42))
    parser.add_argument("--wrap-strength", type=float, default=0.0, help="light wrap from 0 to 1")
    parser.add_argument("--audit", type=Path, help="PNG composited on a dark backdrop")
    args = parser.parse_args()
    if not 0 <= args.wrap_strength <= 1:
        parser.error("--wrap-strength must be between 0 and 1")
    if args.audit and args.audit.resolve() == args.out.resolve():
        parser.error("--audit and --out must be different")
    with Image.open(args.input) as source:
        cutout, stats = extract(source.convert("RGBA"), args.bg_mode, args.edge_wrap_rgb, args.wrap_strength)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    cutout.save(args.out, format="PNG")
    if args.audit:
        args.audit.parent.mkdir(parents=True, exist_ok=True)
        dark = Image.new("RGBA", cutout.size, (18, 22, 28, 255))
        Image.alpha_composite(dark, cutout).convert("RGB").save(args.audit, format="PNG")
    print(json.dumps({**stats, "output": str(args.out), "audit": str(args.audit) if args.audit else None}))


if __name__ == "__main__":
    main()
