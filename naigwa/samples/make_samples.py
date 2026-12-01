#!/usr/bin/env python3
"""Draw the three bundled samples. They are flat diagrams, not photographs."""

import struct
import zlib
from pathlib import Path


def write_png(path, width, height, pixels):
    raw = bytearray()
    for y in range(height):
        raw.append(0)
        raw.extend(pixels[y])

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(bytes(raw), 9))
    png += chunk(b"IEND", b"")
    path.write_bytes(png)


class Canvas:
    def __init__(self, width, height, color):
        self.w = width
        self.h = height
        pixel = bytes((color[0], color[1], color[2], 255))
        self.buf = bytearray(pixel * (width * height))

    def pixel(self, x, y, color):
        if 0 <= x < self.w and 0 <= y < self.h:
            i = (y * self.w + x) * 4
            self.buf[i:i + 3] = bytes(color)

    def fill_rect(self, x, y, w, h, color):
        for yy in range(int(y), int(y + h)):
            for xx in range(int(x), int(x + w)):
                self.pixel(xx, yy, color)

    def fill_ellipse(self, cx, cy, rx, ry, color):
        for y in range(int(cy - ry) - 1, int(cy + ry) + 2):
            for x in range(int(cx - rx) - 1, int(cx + rx) + 2):
                if ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1:
                    self.pixel(x, y, color)

    def fill_circle(self, cx, cy, r, color):
        self.fill_ellipse(cx, cy, r, r, color)

    def rows(self):
        row = self.w * 4
        return [self.buf[y * row:(y + 1) * row] for y in range(self.h)]


def person():
    c = Canvas(480, 640, (236, 239, 244))
    c.fill_rect(214, 230, 28, 36, (232, 190, 158))
    c.fill_ellipse(240, 150, 92, 64, (92, 58, 40))
    c.fill_ellipse(240, 186, 70, 82, (236, 190, 156))
    c.fill_ellipse(240, 132, 78, 36, (92, 58, 40))
    c.fill_ellipse(214, 184, 16, 12, (252, 248, 244))
    c.fill_ellipse(266, 184, 16, 12, (252, 248, 244))
    c.fill_circle(214, 186, 7, (36, 28, 24))
    c.fill_circle(266, 186, 7, (36, 28, 24))
    c.fill_rect(200, 228, 80, 6, (168, 92, 92))
    c.fill_rect(168, 268, 36, 150, (236, 190, 156))
    c.fill_rect(276, 268, 36, 150, (236, 190, 156))
    c.fill_rect(196, 264, 88, 150, (194, 54, 48))
    c.fill_rect(188, 400, 48, 160, (46, 78, 150))
    c.fill_rect(248, 400, 48, 160, (46, 78, 150))
    c.fill_circle(132, 430, 28, (244, 196, 64))
    return c


def anime():
    c = Canvas(480, 640, (250, 246, 252))
    c.fill_ellipse(118, 300, 36, 130, (255, 105, 168))
    c.fill_ellipse(362, 300, 36, 130, (255, 105, 168))
    c.fill_ellipse(240, 150, 100, 78, (255, 105, 168))
    c.fill_ellipse(240, 196, 72, 80, (255, 226, 214))
    c.fill_ellipse(240, 140, 80, 28, (255, 105, 168))
    c.fill_ellipse(208, 196, 22, 26, (255, 255, 255))
    c.fill_ellipse(272, 196, 22, 26, (255, 255, 255))
    c.fill_circle(210, 200, 12, (24, 20, 32))
    c.fill_circle(274, 200, 12, (24, 20, 32))
    c.fill_circle(214, 194, 4, (255, 255, 255))
    c.fill_circle(278, 194, 4, (255, 255, 255))
    c.fill_rect(214, 246, 52, 8, (196, 96, 120))
    c.fill_rect(150, 300, 180, 40, (70, 110, 230))
    for i, half in enumerate(range(90, 0, -6)):
        y = 340 + i * 14
        c.fill_rect(240 - (90 + i * 8), y, (90 + i * 8) * 2, 14, (70, 110, 230))
    c.fill_circle(390, 390, 26, (255, 214, 60))
    return c


def scenery():
    c = Canvas(640, 400, (126, 196, 236))
    c.fill_circle(520, 78, 36, (255, 214, 96))
    c.fill_ellipse(150, 90, 50, 18, (244, 250, 252))
    c.fill_ellipse(190, 96, 36, 16, (244, 250, 252))
    c.fill_ellipse(180, 300, 260, 90, (86, 168, 78))
    c.fill_ellipse(460, 320, 220, 80, (64, 140, 70))
    c.fill_ellipse(300, 360, 340, 70, (96, 176, 84))
    return c


def main():
    out = Path(__file__).resolve().parent
    write_png(out / "person.png", 480, 640, person().rows())
    write_png(out / "anime.png", 480, 640, anime().rows())
    write_png(out / "scenery.png", 640, 400, scenery().rows())


if __name__ == "__main__":
    main()
