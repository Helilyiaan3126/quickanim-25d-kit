import unittest

from PIL import Image, ImageDraw

from cutout_clean import extract


class CutoutEdgesTest(unittest.TestCase):
    def test_thin_detail_keeps_its_color_and_opacity_next_to_another_subject(self):
        image = Image.new("RGBA", (36, 28), "white")
        draw = ImageDraw.Draw(image)
        draw.rectangle((3, 4, 18, 23), fill="red")
        draw.line((21, 5, 21, 22), fill="cyan")

        cutout, _ = extract(image, "flat", (0, 0, 0), 0)

        self.assertEqual(cutout.getpixel((18, 12)), (255, 0, 0, 255))
        self.assertEqual(cutout.getpixel((20, 12))[3], 0)
        self.assertEqual(cutout.getpixel((21, 12)), (0, 255, 255, 255))

    def test_translucent_detail_inside_another_shapes_bounds_keeps_source_alpha(self):
        image = Image.new("RGBA", (40, 40), "white")
        draw = ImageDraw.Draw(image)
        draw.rectangle((2, 2, 37, 37), outline="red", width=10)
        draw.line((13, 15, 13, 24), fill=(0, 255, 255, 128))

        cutout, _ = extract(image, "flat", (0, 0, 0), 0)

        self.assertEqual(cutout.getpixel((13, 18)), (0, 255, 255, 128))

    def test_faint_black_edge_recovers_black_at_its_estimated_coverage(self):
        image = Image.new("RGBA", (24, 24), "white")
        draw = ImageDraw.Draw(image)
        # sRGB 253 is white mixed with about 1.8% black in linear light.
        draw.rectangle((4, 4, 19, 19), fill=(253, 253, 253, 255))
        draw.rectangle((5, 5, 18, 18), fill="black")

        cutout, _ = extract(image, "flat", (0, 0, 0), 0)

        self.assertEqual(cutout.getpixel((4, 12)), (0, 0, 0, 5))
