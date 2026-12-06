"""Rebuilds app/fonts and app/assets. Usage: python build_assets.py LOGO.png ORIGINAL.pdf"""
import json, sys, subprocess, tempfile, pathlib
from fontTools.ttLib import TTFont, newTable
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools import subset
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent / "app"
SRC = "/usr/share/texmf/fonts/opentype/public/tex-gyre/texgyreadventor-{}.otf"
CHARS = [*range(32, 127), *range(160, 384), 0x20B1, 0x2013, 0x2014, 0x2018, 0x2019,
         0x201C, 0x201D, 0x2022, 0x2026, 0x20AC]

def build_font(style):
    font = TTFont(SRC.format(style))
    opts = subset.Options(); opts.layout_features = []; opts.name_IDs = ["*"]; opts.notdef_outline = True
    sub = subset.Subsetter(opts); sub.populate(unicodes=CHARS); sub.subset(font)
    order, glyphs = font.getGlyphOrder(), font.getGlyphSet()
    glyf = newTable("glyf"); glyf.glyphOrder = order; glyf.glyphs = {}
    for name in order:
        pen = TTGlyphPen(None)
        glyphs[name].draw(Cu2QuPen(pen, 1.0, reverse_direction=True))
        glyf.glyphs[name] = pen.glyph()
    del font["CFF "]
    for tag in ("VORG", "GSUB", "GPOS", "GDEF", "DSIG", "kern"):
        if tag in font: del font[tag]
    font["glyf"] = glyf; font["loca"] = newTable("loca")
    maxp = font["maxp"]; maxp.tableVersion = 0x00010000
    for attr in ("maxZones", "maxTwilightPoints", "maxStorage", "maxFunctionDefs", "maxInstructionDefs",
                 "maxStackElements", "maxSizeOfInstructions", "maxComponentElements", "maxComponentDepth"):
        setattr(maxp, attr, 1 if attr == "maxZones" else 0)
    for g in glyf.glyphs.values(): g.recalcBounds(glyf)
    font["post"].formatType = 3.0; font.sfntVersion = "\x00\x01\x00\x00"
    # GUST Font License: modified versions must be renamed
    for rec in font["name"].names:
        if rec.nameID in (1, 3, 4, 6, 16): rec.string = f"RQGothic-{style}"
    font.save(ROOT / "fonts" / f"{style}.ttf")
    font = TTFont(ROOT / "fonts" / f"{style}.ttf")
    upm, hmtx = font["head"].unitsPerEm, font["hmtx"]
    k = 1000 / upm; h = font["head"]; os2 = font["OS/2"]
    return {"glyphs": {str(cp): [font.getGlyphID(n), round(hmtx[n][0] * k)] for cp, n in font.getBestCmap().items()},
            "bbox": [round(v * k) for v in (h.xMin, h.yMin, h.xMax, h.yMax)],
            "ascent": round(font["hhea"].ascent * k), "descent": round(font["hhea"].descent * k),
            "capHeight": round(getattr(os2, "sCapHeight", 740) * k)}

metrics = {s: build_font(s) for s in ("regular", "bold", "italic", "bolditalic")}
(ROOT / "fonts" / "metrics.json").write_text(json.dumps(metrics, separators=(",", ":")))

logo = Image.open(sys.argv[1]).convert("RGBA")
logo.resize((420, 420), Image.LANCZOS).save(ROOT / "assets" / "logo.png", optimize=True)
for n in (192, 512):
    logo.resize((n, n), Image.LANCZOS).save(ROOT / "assets" / f"icon-{n}.png", optimize=True)

with tempfile.TemporaryDirectory() as tmp:
    subprocess.run(["pdftoppm", "-r", "600", "-png", "-singlefile", sys.argv[2], f"{tmp}/p"], check=True)
    page = Image.open(f"{tmp}/p.png").convert("L"); s = 600 / 72
    crop = page.crop((int(185 * s), int(30 * s), int(315.5 * s), int(68 * s)))
    alpha = crop.point(lambda v: 255 - v)
    word = Image.new("RGBA", crop.size, (0, 0, 0, 0)); word.putalpha(alpha)
    word = word.crop(alpha.point(lambda v: 255 if v > 40 else 0).getbbox())
    word.resize((word.width * 2 // 3, word.height * 2 // 3), Image.LANCZOS).save(ROOT / "assets" / "wordmark.png", optimize=True)
