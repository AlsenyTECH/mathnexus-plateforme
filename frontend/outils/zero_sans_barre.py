"""Lot 40 : fabrique public/fonts/mathnexus-texte-*.woff2 : Atkinson Hyperlegible Next, avec un zéro sans barre.

Barré, le 0 ressemble au symbole de l'ensemble vide, gênant dans une application de maths. La police d'origine n'a pas
d'autre zéro : on garde son contour extérieur et on remplace les deux demi-lunes par un seul ovale. Licence OFL
(aucun nom réservé) : la version modifiée porte un autre nom et la même licence.

Le zéro est dans la police entière, et non dans une petite police d'un seul signe (jusqu'au 31/12/2026) : celle-ci laissait
un blanc à la place de chaque 0 sur le PC d'Alseny. Les originaux viennent du paquet npm @fontsource/atkinson-hyperlegible-next.

    pip install fonttools brotli && python outils/zero_sans_barre.py <dossier des originaux>     (depuis frontend/ ; hors construction)
"""
import math
import sys

from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

for graisse in (400, 500, 600, 700):
    police = TTFont(f"{sys.argv[1]}/atkinson-hyperlegible-next-latin-{graisse}-normal.woff2")
    dessin = DecomposingRecordingPen(police.getGlyphSet())
    police.getGlyphSet()["zero"].draw(dessin)
    contours, courant = [], []
    for op in dessin.value:
        courant.append(op)
        if op[0] == "closePath":
            contours.append(courant)
            courant = []
    points = [p for c in contours[1:] for o in c for p in o[1] if p]
    x0, x1 = min(p[0] for p in points), max(p[0] for p in points)
    y0, y1 = min(p[1] for p in points), max(p[1] for p in points)
    cx, cy, rx, ry = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2
    plume = TTGlyphPen(None)
    for nom, args in contours[0]:
        getattr(plume, nom)(*args)
    n, k = 8, 1 / math.cos(math.pi / 8)      # huit arcs quadratiques, en sens inverse du contour : un trou
    sur = lambda i, r=1: (round(cx + r * rx * math.cos(2 * math.pi * i / n)), round(cy + r * ry * math.sin(2 * math.pi * i / n)))
    plume.moveTo(sur(0))
    for i in range(n):
        plume.qCurveTo(sur(i + .5, k), sur(i + 1))
    plume.closePath()
    police["glyf"]["zero"] = plume.glyph()   # « zero.tf » (chiffres de même largeur) reprend ce dessin
    for n_ in police["name"].names:
        if n_.nameID in (1, 3, 4, 6):
            n_.string = "MathNexusTexte" if n_.nameID == 6 else "MathNexus Texte"
    police.flavor = "woff2"
    police.save(f"public/fonts/mathnexus-texte-{graisse}.woff2")
