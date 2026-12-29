"""Build the two original glyphs for the ėṿė header. Coordinates in 1000 units per em."""
from pathlib import Path
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.svgLib.path import parse_path

here = Path(__file__).resolve().parents[1] / 'public' / 'fonts'
family = 'Eve Pen'
e = """M 515 269 L 169 211
       C 183 118 241 72 317 72
       C 382 72 432 99 480 143
       L 519 101
       C 463 27 384 -12 285 -12
       C 129 -12 31 94 31 250
       C 31 419 152 552 312 552
       C 453 552 531 448 525 285
       Q 525 271 515 269 Z
       M 165 282 L 397 324
       C 397 425 363 486 298 486
       C 227 486 168 400 165 282 Z"""
v = """M 8 515 L 140 552
       C 163 530 180 494 201 432
       L 305 138
       L 405 402
       C 421 448 425 479 418 528
       L 526 552
       C 536 500 517 447 492 389
       L 320 0
       Q 310 -12 278 -12
       L 224 -12
       L 68 409
       C 51 454 34 481 8 501 Z"""

def outline(body, dot=None):
    tt = TTGlyphPen(None)
    pen = Cu2QuPen(tt, max_err=0.5)
    parse_path(body, pen)
    if dot:
        x, y = dot
        r, b = 72, 39.765
        pen.moveTo((x, y+r))
        pen.curveTo((x+b,y+r),(x+r,y+b),(x+r,y))
        pen.curveTo((x+r,y-b),(x+b,y-r),(x,y-r))
        pen.curveTo((x-b,y-r),(x-r,y-b),(x-r,y))
        pen.curveTo((x-r,y+b),(x-b,y+r),(x,y+r))
        pen.closePath()
    return tt.glyph()

def build():
    fb = FontBuilder(1000, isTTF=True)
    glyphs = {
        '.notdef': outline('M 40 0 V 540 H 460 V 0 Z M 108 70 H 392 V 470 H 108 Z'),
        'edotaccent': outline(e, (286,712)),
        'uni1E7F': outline(v, (271,-172)),
        # Browsers also look up U+0020 when choosing a line's primary font metrics.
        'space': TTGlyphPen(None).glyph(),
    }
    fb.setupGlyphOrder(list(glyphs))
    fb.setupCharacterMap({0x20:'space', 0x117:'edotaccent', 0x1E7F:'uni1E7F'})
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics({'.notdef':(500,40), 'edotaccent':(571,31), 'uni1E7F':(541,8), 'space':(250,0)})
    fb.setupHorizontalHeader(ascent=800, descent=-260, lineGap=0)
    fb.setupNameTable({'familyName':family,'styleName':'SemiBold','fullName':family+' SemiBold',
        'uniqueFontIdentifier':'EvePen-SemiBold-1.000','psName':'EvePen-SemiBold','version':'Version 1.000'})
    fb.setupOS2(version=4,sTypoAscender=800,sTypoDescender=-260,sTypoLineGap=0,usWinAscent=800,
        usWinDescent=260,usWeightClass=600,sxHeight=540,sCapHeight=720,fsSelection=0x80)
    fb.setupPost()
    fb.font.recalcTimestamp = False
    fb.font['head'].created = fb.font['head'].modified = 3881347200
    fb.font.flavor = 'woff2'
    fb.save(here/'eve-wordmark-v1.woff2')

if __name__ == '__main__':
    build()
