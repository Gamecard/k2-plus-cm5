# Web-Seiten auf dem Pi: „CFS-Fächer“ und „Drucker-Werte“

Zwei einzelne HTML-Seiten, die nginx auf dem Pi unter `/cfs/` ausliefert. Sie brauchen nur Moonraker, keine
weitere Software. `install.sh` kopiert sie nach `~/cfs-faecher/`, legt die Menüeinträge in Mainsail an
(`config/.theme/navi.json`) und trägt den nginx-Block ein (siehe [`../install/README.md`](../install/README.md)).

| Seite | Adresse | Zweck |
|---|---|---|
| `index.html` | `http://<pi>/cfs/` | Farbe und Material je CFS-Fach eintragen (für OrcaSlicer „Synchronisieren“) |
| `einstellungen.html` | `http://<pi>/cfs/einstellungen.html` | Werte des Druckers ansehen und ändern, die der Slicer nicht einstellen kann |

## Drucker-Werte

Die Seite zeigt die Werte aus der Klipper-Konfiguration, die für den Alltag wichtig sind, jeweils mit Erklärung.
Neben jedem Wert steht, was **gerade gilt** und was der **Standard** ist; ein Knopf stellt den Standard wieder her.
Werte, die vom Standard abweichen, haben einen blauen Rand.

![Seite Drucker-Werte, oberer Teil](../../bilder/drucker-werte-uebersicht.png)

- **Speichern** ändert genau eine Zeile je Wert in `printer.cfg`, `k2-module.cfg` oder `macros.cfg`. Vorher legt die
  Seite eine Kopie der alten Datei unter `config/k2/sicherung-werte/` ab und prüft, dass sie lesbar angekommen ist.
- Wirksam wird eine Änderung erst nach **Klipper neu starten** (Knopf unten). Der Knopf ist gesperrt, solange ein
  Druck läuft.
- Werte, die das Modul auf dem Drucker noch nicht kennt (ältere Modulfassung), werden nur angezeigt. Eine
  unbekannte Option in der Datei ließe Klipper nicht mehr starten.
- Die Liste der Werte steht als Tabelle `WERTE` in `einstellungen.html` (Abschnitt, Option, Grenzen, Standard, Text).

### Düsenabstand der ersten Schicht

Drei Dinge bestimmen, wie hoch die Düse in der ersten Schicht fährt:

1. **Düsenabstand zum Bett** (`[k2_prtouch] z_offset`): fester Wert für alle Materialien.
2. **Grundwert als Kurve** (`[k2_nozzle_tempcomp] kurve_220`, `kurve_260`): Zuschlag je nach Düsentemperatur. Die
   Seite zeigt die Kurve als Bild; sie bewegt sich beim Ändern der beiden Werte sofort mit.
3. **Korrektur je Material** (`material_pla`, `material_asa`, …): Zusatz nur für das gerade gedruckte Material.
   Das Material kommt aus der Druckdatei (`; filament_type = …`), sonst vom Eintrag auf der Seite „CFS-Fächer“.

![Kurve: Zugabe über die Düsentemperatur, mit zwei Beispiel-Korrekturen](../../bilder/drucker-werte-kurve.png)

Im Bild sind zwei Korrekturen als Beispiel eingetragen (PLA −0,02 mm, ASA +0,02 mm). Einzelheiten zur Rechnung:
[`../README-k2_nozzle_tempcomp.md`](../README-k2_nozzle_tempcomp.md).

### Wert messen: Erste-Schicht-Test

Niemand muss die Zahl kennen. Der Assistent druckt fünf Felder mit leicht unterschiedlichem Düsenabstand
(−0,06 … +0,06 mm um den geltenden Stand, Feld 3 = unverändert). Danach klickt man das schönste Feld an, und die
Seite trägt die Korrektur für dieses Material ein.

![Assistent „Wert messen“](../../bilder/drucker-werte-assistent.png)

- Die Seite erzeugt die Testdatei selbst, lädt sie nach `gcodes/` hoch und startet sie erst nach der Rückfrage,
  ob die Druckplatte leer ist. Vorlage ist [`../kalibrierung/erste_schicht.py`](../kalibrierung/erste_schicht.py);
  der Test vergleicht beide Ausgaben Zeile für Zeile.
- Jedes Feld trägt seine Nummer als erhabene Ziffer (zweite Schicht, vorn links), damit man es auch erkennt, wenn
  sich die dünne Folie von der Platte gelöst hat.
- Zweimal ansehen: heiß (Wellen oder raue Streifen = Düse zu tief, das bessere Feld hat eine höhere Nummer) und
  abgekühlt (Bahnen gehen auseinander = Düse zu hoch, das bessere Feld hat eine kleinere Nummer). Dass sich die
  Folie beim Abkühlen wölbt, ist normal und zählt nicht.
- Liegt das beste Feld am Rand (Feld 1 oder 5), den Test nach dem Speichern noch einmal fahren.

## Tests

`node test_einstellungen.js` prüft die Logik der Seite ohne Browser (Zeilen ändern, Grenzen, Kurve, Testdatei);
`pack.sh --tests` ruft ihn auf, wenn `node` vorhanden ist. Mit einem Ordner als Argument läuft er gegen andere
Konfigurationsdateien: `node test_einstellungen.js <ordner mit printer.cfg, k2-module.cfg, macros.cfg>`.
