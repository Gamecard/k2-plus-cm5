#!/usr/bin/env python3
"""Erste-Schicht-Test für den K2 Plus: fünf Felder nebeneinander, jedes mit
anderem Düsenabstand (Z-Zugabe), sonst genau wie die erste Schicht aus dem
Slicer-Profil (0,2 mm, Linienbreite 0,5, Füllung 105 mm/s, Fluss 0,95,
Beschleunigung 500). Das Feld mit der glattesten Fläche ohne Wellen und ohne
Lücken zwischen den Bahnen zeigt die richtige Zugabe.

Die Zugabe steckt direkt in den Z-Koordinaten (kein SET_GCODE_OFFSET), nach
einem Abbruch bleibt also nichts verstellt.

Aufruf: erste_schicht.py AUSGABE.gcode [WERKZEUG=2] [DUESE=220] [BETT=50]
        [KAMMER=0] [ACCEL=500] [PA=0] [MATERIAL=PLA]
ASA wie Profil „ASA+ DXC-2“: erste_schicht.py X.gcode 0 260 100 55 2000 0.037 ASA
Feld n hat vorn n kurze Striche und trägt seine Nummer als erhabene Ziffer
(zweite Schicht, vorn links auf dem Feld) – so bleibt sie lesbar, wenn sich
die Folie von der Platte löst. Feld 1 = links."""
import math
import sys

AUS = sys.argv[1]
WERKZEUG = int(sys.argv[2]) if len(sys.argv) > 2 else 2     # T2 = Slot C (PLA)
DUESE = int(sys.argv[3]) if len(sys.argv) > 3 else 220
BETT = int(sys.argv[4]) if len(sys.argv) > 4 else 50
KAMMER = int(sys.argv[5]) if len(sys.argv) > 5 else 0       # M191 vor START_PRINT
ACCEL_ARG = int(sys.argv[6]) if len(sys.argv) > 6 else 500
PA = float(sys.argv[7]) if len(sys.argv) > 7 else 0.0       # 0 = Druckerwert lassen
MATERIAL = sys.argv[8] if len(sys.argv) > 8 else "PLA"
# mm über dem Slicer-Z; 9. Argument z. B. "-0.06,-0.03,0,0.03,0.06" (nach dem
# Einstellen des Grundwerts: um 0 herum, damit auch „Düse zu hoch“ sichtbar wird)
ZUGABEN = ([float(x) for x in sys.argv[9].split(",")] if len(sys.argv) > 9
           else [0.00, 0.03, 0.06, 0.09, 0.12])
SCHICHT, BREITE, FLUSS = 0.2, 0.5, 0.95
V_RAND, V_FUELL, V_FAHRT = 60.0, 105.0, 200.0   # mm/s
ACCEL_TEST, ACCEL_STD = ACCEL_ARG, 30000
# Feldgröße: 10. Argument "BxT" in mm, z. B. "40x50" (kleiner = schneller, aber
# Wellen bauen sich erst über eine gewisse Strecke auf)
FELD_B, FELD_T = ([float(x) for x in sys.argv[10].lower().split("x")]
                  if len(sys.argv) > 10 else [55.0, 80.0])
LUECKE = 10.0
MITTE_X, MITTE_Y = 175.0, 180.0
FIL = math.pi * (1.75 / 2) ** 2
# Bahnquerschnitt und Bahnabstand wie im Slicer (Rechteck mit Halbkreisen)
QUER = (BREITE - SCHICHT) * SCHICHT + math.pi * (SCHICHT / 2) ** 2
ABSTAND = BREITE - SCHICHT * (1 - math.pi / 4)

# Ziffer auf dem Feld: Sieben-Segment-Striche, 8 x 14 mm, vorn links mit 6 mm
# Rand; oben = +Y (von vorn lesbar). Je Segment zwei Bahnen nebeneinander.
ZIFFER_B, ZIFFER_H, ZIFFER_RAND, V_ZIFFER = 8.0, 14.0, 6.0, 30.0
SEGMENTE = {  # (x0, y0, x1, y1) in Anteilen von Breite/Höhe
    "a": (0, 1, 1, 1), "b": (1, 1, 1, 0.5), "c": (1, 0.5, 1, 0), "d": (1, 0, 0, 0),
    "e": (0, 0, 0, 0.5), "f": (0, 0.5, 0, 1), "g": (0, 0.5, 1, 0.5)}
ZIFFERN = {1: "bc", 2: "abged", 3: "abgcd", 4: "fgbc", 5: "afgcd",
           6: "afedcg", 7: "abc", 8: "abcdefg", 9: "gfabcd"}

L = []
a = L.append
summe = {"e": 0.0, "weg": 0.0}


def e(laenge):
    v = laenge * QUER * FLUSS / FIL
    summe["e"] += v
    summe["weg"] += laenge
    return v


def fahrt(x, y, z):
    a("G1 Z%.3f F600" % (z + 1.0))
    a("G1 X%.3f Y%.3f F%d" % (x, y, V_FAHRT * 60))
    a("G1 Z%.3f F600" % z)


def linie(x, y, qx, qy, v):
    a("G1 X%.3f Y%.3f E%.5f F%d" % (qx, qy, e(math.hypot(qx - x, qy - y)), v * 60))


def ziffer(nr, xa, ya, z):
    """Ziffer nr als erhabene Striche in der Höhe z (Unterkante links xa/ya)."""
    for seg in ZIFFERN.get(nr, ""):
        fx0, fy0, fx1, fy1 = SEGMENTE[seg]
        px, py = xa + fx0 * ZIFFER_B, ya + fy0 * ZIFFER_H
        qx, qy = xa + fx1 * ZIFFER_B, ya + fy1 * ZIFFER_H
        # zweite Bahn um eine Bahnbreite versetzt (senkrecht zum Strich)
        dx, dy = (0.0, ABSTAND) if abs(qy - py) < 1e-9 else (ABSTAND, 0.0)
        fahrt(px, py, z)
        linie(px, py, qx, qy, V_ZIFFER)
        linie(qx, qy, qx + dx, qy + dy, V_ZIFFER)
        linie(qx + dx, qy + dy, px + dx, py + dy, V_ZIFFER)


n = len(ZUGABEN)
gesamt = n * FELD_B + (n - 1) * LUECKE
links = MITTE_X - gesamt / 2
y0, y1 = MITTE_Y - FELD_T / 2, MITTE_Y + FELD_T / 2
felder = [(links + i * (FELD_B + LUECKE), links + i * (FELD_B + LUECKE) + FELD_B)
          for i in range(n)]

a("; Erste-Schicht-Test K2 Plus: Z-Zugabe je Feld (links -> rechts): %s mm"
  % ", ".join("%+.2f" % z for z in ZUGABEN))
a("; printer_model = Creality K2 Plus")
a("; nozzle_diameter = 0.4")
a("; layer_height = %g" % SCHICHT)
a("; filament_type = %s" % MATERIAL)
a("; MINX = %.1f" % (felder[0][0] - 2)); a("; MINY = %.1f" % (y0 - 12))
a("; MAXX = %.1f" % (felder[-1][1] + 2)); a("; MAXY = %.1f" % (y1 + 2))
for i, (xa, xb) in enumerate(felder):
    a("EXCLUDE_OBJECT_DEFINE NAME=feld_%d CENTER=%g,%g POLYGON=[[%g,%g],[%g,%g],[%g,%g],[%g,%g]]"
      % (i + 1, (xa + xb) / 2, MITTE_Y, xa, y0 - 10, xb, y0 - 10, xb, y1, xa, y1))
if KAMMER:
    # wie die Slicer-Datei: Kammer vorheizen und warten (Hochtemperatur-Material)
    a("M106 P2 S255"); a("M191 S%d" % KAMMER); a("M106 P2 S0")
a("M140 S0"); a("M104 S0")
a("START_PRINT EXTRUDER_TEMP=%d BED_TEMP=%d" % (DUESE, BETT))
a("T%d" % WERKZEUG)
a("M109 S%d" % DUESE)
a("G90"); a("M83"); a("M106 S0")
if PA:
    a("SET_PRESSURE_ADVANCE ADVANCE=%g" % PA)
# Reinigungslinie wie im Slicer-Start (Bettrand vorn links)
a("G1 Z3 F600"); a("G1 Y150 F12000"); a("G1 X0 F12000"); a("G1 Z0.2 F600")
a("G1 X0 Y0 E15 F6000"); a("G1 X150 Y0 E15 F6000")
a("G1 Z1 F600")
a("SET_PRINT_STATS_INFO TOTAL_LAYER=1")
a(";LAYER_CHANGE"); a(";Z:%g" % SCHICHT); a("SET_PRINT_STATS_INFO CURRENT_LAYER=1")
a("SET_VELOCITY_LIMIT ACCEL=%d" % ACCEL_TEST)

for i, ((xa, xb), zug) in enumerate(zip(felder, ZUGABEN)):
    z = SCHICHT + zug
    a("EXCLUDE_OBJECT_START NAME=feld_%d" % (i + 1))
    a("; Feld %d: Z-Zugabe %+.2f mm (Z %.2f)" % (i + 1, zug, z))
    # Kennung: i+1 kurze Striche vor dem Feld
    # (Abstand höchstens 6 mm, bei vielen schmalen Feldern enger)
    for k in range(i + 1):
        sx = xa + 6 + k * min(6.0, (FELD_B - 12) / max(1, n - 1))
        fahrt(sx, y0 - 10, z)
        linie(sx, y0 - 10, sx, y0 - 3, V_RAND)
    # Rand (eine Bahn)
    h = BREITE / 2
    fahrt(xa + h, y0 + h, z)
    ecken = [(xa + h, y0 + h), (xb - h, y0 + h), (xb - h, y1 - h), (xa + h, y1 - h), (xa + h, y0 + h)]
    for (px, py), (qx, qy) in zip(ecken, ecken[1:]):
        linie(px, py, qx, qy, V_RAND)
    # Füllung: Bahnen unter 45° (wie „monotonic“), Zickzack
    ins = BREITE - 0.08                      # leichte Überlappung mit dem Rand
    fx0, fx1, fy0, fy1 = xa + ins, xb - ins, y0 + ins, y1 - ins
    schritt = ABSTAND * math.sqrt(2)
    c = (fx0 - fy1) + schritt / 2
    pos = None
    hin = True
    while c < fx1 - fy0:
        sxa = max(fx0, fy0 + c)
        sxb = min(fx1, fy1 + c)
        if sxb - sxa > 0.2:
            p, q = (sxa, sxa - c), (sxb, sxb - c)
            if not hin:
                p, q = q, p
            if pos is None:
                fahrt(p[0], p[1], z)
            else:
                linie(pos[0], pos[1], p[0], p[1], V_FUELL)   # Wende am Rand
            linie(p[0], p[1], q[0], q[1], V_FUELL)
            pos = q
            hin = not hin
        c += schritt
    # Nummer als erhabene Ziffer auf dem Feld (zweite Schicht)
    ziffer(i + 1, xa + ZIFFER_RAND, y0 + ZIFFER_RAND, z + SCHICHT)
    a("EXCLUDE_OBJECT_END NAME=feld_%d" % (i + 1))

a("G1 Z5 F600")
a("SET_VELOCITY_LIMIT ACCEL=%d" % ACCEL_STD)
if PA:
    a("SET_PRESSURE_ADVANCE ADVANCE=0.038")     # Wert aus printer.cfg
a("END_PRINT")
if KAMMER:
    a("M141 S0")
open(AUS, "w").write("\n".join(L) + "\n")
print("Felder %d, X %.1f..%.1f, Y %.1f..%.1f, Bahnweg %.1f m, Filament %.2f m, Zeilen %d"
      % (n, felder[0][0], felder[-1][1], y0 - 10, y1, summe["weg"] / 1000,
         summe["e"] / 1000, len(L)))
