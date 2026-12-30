#!/usr/bin/env python3
"""Draw the emerald SoR mark used for the iOS icon and splash."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "resources"
INK = (15, 23, 42, 255)
EMERALD = (16, 185, 129, 255)
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def mark(size: int, background: tuple[int, int, int, int]) -> Image.Image:
    image = Image.new("RGBA", (size, size), background)
    draw = ImageDraw.Draw(image)
    font = ImageFont.truetype(FONT, int(size * 0.28))
    text = "SoR"
    box = draw.textbbox((0, 0), text, font=font)
    width = box[2] - box[0]
    height = box[3] - box[1]
    draw.text(((size - width) / 2 - box[0], (size - height) / 2 - box[1]), text, font=font, fill=EMERALD)
    return image


def main() -> None:
    OUT.mkdir(exist_ok=True)
    icon = mark(1024, INK).convert("RGB")
    icon.save(OUT / "icon.png", "PNG")
    splash = Image.new("RGB", (2732, 2732), INK[:3])
    emblem = mark(900, INK).convert("RGB")
    splash.paste(emblem, ((2732 - 900) // 2, (2732 - 900) // 2))
    splash.save(OUT / "splash.png", "PNG")
    splash.save(OUT / "splash-dark.png", "PNG")
    print("wrote resources/icon.png and splash images")


if __name__ == "__main__":
    main()
