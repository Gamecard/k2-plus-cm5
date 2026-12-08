#!/usr/bin/env node
// Prüft die Logik der Seite einstellungen.html ohne Browser (node).
// Aufruf: node test_einstellungen.js [ORDNER mit printer.cfg + k2-module.cfg]
// Standard-Ordner: ../config-pi (Auslieferung im Repo).
"use strict";
const fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "einstellungen.html"), "utf8");
const a = html.indexOf("// --- LOGIK BEGIN"), b = html.indexOf("// --- LOGIK END");
if (a < 0 || b < 0) { console.log("ERGEBNIS: FEHLER (Marken fehlen)"); process.exit(1); }
const L = new Function(html.slice(a, b) + "\nreturn {DATEIEN, WERTE, zeilenTeile, "
  + "findeOption, setzeOption, alsText, alsWert, pruefe, gleich, zeige, "
  + "aendereDateien, stempel, kurve, summe, MATERIAL_TEMP, testGcode, neueKorrektur, TEST_ZUGABEN, TEST_MATERIAL, TEST_ARTEN};")();
const dir = process.argv[2] || path.join(__dirname, "..", "config-pi");
const dateien = {};
for (const n of L.DATEIEN) dateien[n] = fs.readFileSync(path.join(dir, n), "utf8");

let ok = 0, fehler = 0;
function check(name, bed, info) {
  if (bed) ok++; else { fehler++; console.log("FAIL " + name + (info !== undefined ? ": " + JSON.stringify(info) : "")); }
}
const W = Object.fromEntries(L.WERTE.map(w => [w.id, w]));
function diffZeilen(x, y) {
  const p = x.split("\n"), q = y.split("\n"); const d = [];
  if (p.length !== q.length) return [["Zeilenzahl", p.length, q.length]];
  for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) d.push([i + 1, p[i], q[i]]);
  return d;
}

// 1) jede Option der Liste: Abschnitt in den echten Dateien vorhanden
for (const w of L.WERTE) {
  let kopf = false, zeile = false;
  for (const n of L.DATEIEN) {
    const f = L.findeOption(dateien[n], w.sektion, w.option);
    kopf = kopf || f.kopf >= 0; zeile = zeile || f.zeile >= 0;
  }
  check("Abschnitt [" + w.sektion + "] vorhanden", kopf);
  check(w.id + ": Standard gültig", L.pruefe(w, w.standard) === "", w.standard);
  check(w.id + ": Erklärung + Titel", w.text.length > 40 && w.titel.length > 5);
}
// 2) z_offset: genau eine Zeile ändert sich, Kommentare/Rest bleiben
{
  // Zielwert muss sich vom Stand der Datei unterscheiden (Drucker-Datei kann -0.09 schon haben)
  const zalt = L.alsWert(W.z_offset, L.findeOption(dateien["printer.cfg"], "k2_prtouch", "z_offset").wert);
  const zneu = Math.abs(zalt + 0.09) < 1e-9 ? -0.05 : -0.09;
  const neu = L.aendereDateien(dateien, [{w: W.z_offset, wert: zneu}]);
  check("z_offset: nur printer.cfg", Object.keys(neu).join() === "printer.cfg", Object.keys(neu));
  const d = diffZeilen(dateien["printer.cfg"], neu["printer.cfg"]);
  check("z_offset: genau 1 Zeile", d.length === 1 && d[0][2] === "z_offset: " + zneu.toFixed(2), d);
  check("z_offset: wieder lesbar", L.alsWert(W.z_offset, L.findeOption(neu["printer.cfg"], "k2_prtouch", "z_offset").wert) === zneu);
  const zur = L.aendereDateien(neu, [{w: W.z_offset, wert: L.alsWert(W.z_offset, L.findeOption(dateien["printer.cfg"], "k2_prtouch", "z_offset").wert)}]);
  check("z_offset: zurück = Original (bis auf Schreibweise)", diffZeilen(dateien["printer.cfg"], zur["printer.cfg"]).length <= 1);
}
// 3) Groß-/Kleinschreibung (Tn_extrude_temp), Datei k2-module.cfg
{
  const f = L.findeOption(dateien["k2-module.cfg"], "k2_box", "tn_extrude_temp");
  check("Tn_extrude_temp gefunden (klein gesucht)", f.zeile >= 0 && L.alsWert(W.tn_extrude_temp, f.wert) === 220, f);
  const neu = L.aendereDateien(dateien, [{w: W.tn_extrude_temp, wert: 240}]);
  const d = diffZeilen(dateien["k2-module.cfg"], neu["k2-module.cfg"]);
  check("Tn_extrude_temp: 1 Zeile, Schreibweise des Namens bleibt", d.length === 1 && /^Tn_extrude_temp: 240/.test(d[0][2]), d);
}
// 4) Option fehlt in der Datei -> direkt unter dem Abschnittskopf einfügen
{
  const ohne = {"printer.cfg": dateien["printer.cfg"],
    "k2-module.cfg": dateien["k2-module.cfg"].split("\n").filter(z => !/^recut_tries\s*:/.test(z)).join("\n")};
  check("recut_tries fehlt vorher", L.findeOption(ohne["k2-module.cfg"], "k2_box", "recut_tries").zeile === -1);
  const neu = L.aendereDateien(ohne, [{w: W.recut_tries, wert: 2}]);
  const z = neu["k2-module.cfg"].split("\n"), k = z.indexOf("[k2_box]");
  check("recut_tries eingefügt unter [k2_box]", z[k + 1] === "recut_tries: 2" && z.length === ohne["k2-module.cfg"].split("\n").length + 1, z.slice(k, k + 3));
}
// 5) mehrere Änderungen auf einmal, zwei Dateien
{
  const neu = L.aendereDateien(dateien, [{w: W.z_offset, wert: -0.03}, {w: W.pressure_advance, wert: 0.042},
    {w: W.stub_clear_tries, wert: 0}, {w: W.end_print_unload, wert: false}, {w: W.chamber_target, wert: 35}]);
  const d1 = diffZeilen(dateien["printer.cfg"], neu["printer.cfg"] || dateien["printer.cfg"]);
  const d2 = diffZeilen(dateien["k2-module.cfg"], neu["k2-module.cfg"]);
  check("mehrere: printer.cfg höchstens 3 Zeilen", d1.length >= 2 && d1.length <= 3 && d1.every(x => /^(z_offset: -0\.03|pressure_advance: 0\.042|target_temp: 35)/.test(x[2])), d1);
  check("mehrere: k2-module.cfg 2 Zeilen", d2.length === 2 && d2.some(x => /^stub_clear_tries: 0/.test(x[2])) && d2.some(x => /^end_print_unload: False/.test(x[2])), d2);
  check("pressure_advance_smooth_time unberührt", !d1.some(x => /smooth_time/.test(x[1])));
}
// 6) SAVE_CONFIG-Block hat Vorrang und behält seine Form; Kommentar bleibt
{
  const t = "[extruder]\npressure_advance: 0.038 # Stock\nmax_temp: 300\n\n#*# <--- SAVE_CONFIG --->\n#*# [extruder]\n#*# control = pid\n#*# pressure_advance = 0.050\n";
  const f = L.findeOption(t, "extruder", "pressure_advance");
  check("autosave gefunden", f.auto && f.wert === "0.050" && f.kopf === 0, f);
  const n = L.setzeOption(t, "extruder", "pressure_advance", "0.045");
  check("autosave-Zeile geändert, normale bleibt", n.includes("#*# pressure_advance = 0.045") && n.includes("pressure_advance: 0.038 # Stock"), n);
  const n2 = L.setzeOption("[extruder]\npressure_advance: 0.038 # Stock\n", "extruder", "pressure_advance", "0.040");
  check("Kommentar hinter dem Wert bleibt", n2 === "[extruder]\npressure_advance: 0.040 # Stock\n", n2);
  check("Abschnitt fehlt -> Fehler", (() => { try { L.setzeOption(t, "gibtsnicht", "x", "1"); return false; } catch (e) { return true; } })());
  check("auskommentierte Zeile zählt nicht", L.findeOption("[a]\n#x: 1\n", "a", "x").zeile === -1);
  check("gleicher Name in anderem Abschnitt zählt nicht", L.findeOption("[a]\nx: 1\n[b]\nx: 2\n", "b", "x").wert === "2");
}
// 7) Grenzen und Formate
check("zu groß abgelehnt", L.pruefe(W.z_offset, 0.5) !== "" && L.pruefe(W.z_offset, -0.5) !== "");
check("Kommazahl bei ganz abgelehnt", L.pruefe(W.recut_tries, 2.5) !== "" && L.pruefe(W.recut_tries, 6) !== "");
check("NaN abgelehnt", L.pruefe(W.z_offset, NaN) !== "");
check("ungültig -> aendereDateien wirft", (() => { try { L.aendereDateien(dateien, [{w: W.z_offset, wert: 3}]); return false; } catch (e) { return true; } })());
check("Text: z_offset 2 Stellen", L.alsText(W.z_offset, -0.09) === "-0.09" && L.alsText(W.z_offset, 0) === "0.00");
check("Text: PA 3 Stellen, ganz, bool", L.alsText(W.pressure_advance, 0.04) === "0.040" && L.alsText(W.recut_tries, 3) === "3" && L.alsText(W.end_print_unload, false) === "False");
check("Wert lesen", L.alsWert(W.end_print_unload, "True") === true && L.alsWert(W.end_print_unload, false) === false && L.alsWert(W.recut_tries, "3") === 3 && L.alsWert(W.z_offset, "x") === null);
check("Anzeige", L.zeige(W.z_offset, -0.09) === "−0,09 mm" && L.zeige(W.end_print_unload, true) === "An" && L.zeige(W.recut_tries, null) === "–");
check("unverändert -> keine Datei", Object.keys(L.aendereDateien(dateien, [{w: W.stub_clear_tries, wert: 3}])).length <= 1);
check("Stempel", /^\d{8}-\d{6}$/.test(L.stempel(new Date(2026, 11, 7, 23, 5, 9))) && L.stempel(new Date(2026, 11, 7, 23, 5, 9)) === "20261207-230509");
// 8) Auswahl-Werte, verbotene Zahlen, Makro-Variablen (macros.cfg)
check("mindestens 30 Werte, IDs eindeutig", L.WERTE.length >= 30 && new Set(L.WERTE.map(w => w.id)).size === L.WERTE.length, L.WERTE.length);
check("wahl: lesen/prüfen/anzeigen", L.alsWert(W.fanwatch, "Report") === "report" && L.alsWert(W.fanwatch, "x") === null
  && L.pruefe(W.fanwatch, "act") === "" && L.pruefe(W.fanwatch, "kaputt") !== "" && L.zeige(W.fanwatch, "off") === "Aus" && L.alsText(W.fanwatch, "act") === "act");
check("verboten: home_verify 1 abgelehnt, 0 und 3 erlaubt", L.pruefe(W.home_verify, 1) !== "" && L.pruefe(W.home_verify, 0) === "" && L.pruefe(W.home_verify, 3) === "");
{
  const neu = L.aendereDateien(dateien, [{w: W.hoch_luefter, wert: 40}, {w: W.fanwatch, wert: "act"}]);
  const d1 = diffZeilen(dateien["macros.cfg"], neu["macros.cfg"]);
  const d2 = diffZeilen(dateien["k2-module.cfg"], neu["k2-module.cfg"]);
  check("Makro-Variable: 1 Zeile in macros.cfg", d1.length === 1 && d1[0][2] === "variable_hoch_luefter_max: 40", d1);
  check("mode nur in [k2_fanwatch], nicht in [k2_mesh_guard]", d2.length === 1 && /^mode: act/.test(d2[0][2])
    && L.findeOption(neu["k2-module.cfg"], "k2_mesh_guard", "mode").wert === L.findeOption(dateien["k2-module.cfg"], "k2_mesh_guard", "mode").wert, d2);
}
for (const w of L.WERTE) {
  let f = null;
  for (const n of L.DATEIEN) { const x = L.findeOption(dateien[n], w.sektion, w.option); if (x.zeile >= 0) { f = x; break; } }
  if (f) check(w.id + ": Wert in der Datei lesbar und gültig", L.alsWert(w, f.wert) !== null && L.pruefe(w, L.alsWert(w, f.wert)) === "", f.wert);
}
// 9) Kurve + Korrektur je Material ([k2_nozzle_tempcomp], 08.12.2026)
{
  const ids = ["kurve_220", "kurve_260", "material_pla", "material_petg", "material_abs", "material_asa", "material_tpu"];
  check("Kurve und Materialien in der Liste", ids.every(i => W[i]), ids.filter(i => !W[i]));
  check("Kurve: 3 Nachkommastellen, Grenzen 0..0,2", L.alsText(W.kurve_220, 0.045) === "0.045" && L.pruefe(W.kurve_220, 0.21) !== "" && L.pruefe(W.kurve_220, -0.01) !== "" && L.pruefe(W.kurve_260, 0.2) === "");
  check("Material: ±0,10 erlaubt, mehr nicht", L.pruefe(W.material_pla, -0.1) === "" && L.pruefe(W.material_pla, 0.1) === "" && L.pruefe(W.material_pla, 0.11) !== "" && L.alsText(W.material_pla, -0.02) === "-0.02");
  // ohne Einträge in der Datei: Zeilen kommen direkt unter den Abschnittskopf
  const ohne = Object.assign({}, dateien, {"k2-module.cfg": dateien["k2-module.cfg"].split("\n").filter(z => !/^(kurve_|material_)/.test(z)).join("\n")});
  const neu = L.aendereDateien(ohne, [{w: W.kurve_220, wert: 0.045}, {w: W.material_pla, wert: -0.02}]);
  const z = neu["k2-module.cfg"].split("\n"), k = z.indexOf("[k2_nozzle_tempcomp]");
  check("neue Optionen unter [k2_nozzle_tempcomp]", k >= 0 && z.slice(k + 1, k + 3).sort().join("|") === "kurve_220: 0.045|material_pla: -0.02", z.slice(k, k + 4));
  check("genau 2 Zeilen mehr, sonst nichts", z.length === ohne["k2-module.cfg"].split("\n").length + 2 && Object.keys(neu).join() === "k2-module.cfg");
  const neu2 = L.aendereDateien(neu, [{w: W.material_pla, wert: 0.03}]);
  check("vorhandene Materialzeile wird ersetzt, nicht verdoppelt", (neu2["k2-module.cfg"].match(/^material_pla:/mg) || []).length === 1 && /^material_pla: 0\.03$/m.test(neu2["k2-module.cfg"]));
  // Standard muss dem entsprechen, was das Modul ohne Eintrag meldet (Stock-Kurve 0,04996 / 0,09076),
  // sonst zeigt die Seite eine Änderung an, die es nicht gibt
  check("Standard der Kurve = gerundeter Stock-Wert", L.alsText(W.kurve_220, 0.04996) === L.alsText(W.kurve_220, W.kurve_220.standard)
    && L.alsText(W.kurve_260, 0.09076) === L.alsText(W.kurve_260, W.kurve_260.standard), [W.kurve_220.standard, W.kurve_260.standard]);
  check("braucht: nur mit neuem Modul", W.kurve_220.braucht({k2_nozzle_tempcomp: {enabled: true}}) === false && W.kurve_220.braucht({k2_nozzle_tempcomp: {materials: {}}}) === true && W.material_asa.braucht({}) === false);
  check("aktiv: Kurve und Material aus dem Modulstatus", W.kurve_220.aktiv({k2_nozzle_tempcomp: {kurve_220: 0.04996}}) === 0.04996 && W.material_pla.aktiv({k2_nozzle_tempcomp: {materials: {pla: -0.02}}}) === -0.02 && W.material_asa.aktiv({k2_nozzle_tempcomp: {materials: {}}}) === 0);
}
// 10) Kurvenbild: dieselbe Rechnung wie im Modul k2_nozzle_tempcomp
{
  const nah = (a, b, tol) => Math.abs(a - b) < (tol || 1e-9);
  const f = L.kurve(0.04996, 0.09076);          // Stock: a 5,1e-06, c 0,017316
  check("Kurve trifft die Stützwerte", nah(f(220), 0.04996) && nah(f(260), 0.09076));
  check("Kurve = Stock-Formel bei 240 °C und knapp über 140 °C", nah(f(240), 5.1e-06 * 100 * 100 + 0.017316, 2e-5) && nah(f(141), 5.1e-06 + 0.017316, 2e-5), [f(240), f(141)]);
  check("bis zur Antast-Temperatur 0", f(140) === 0 && f(100) === 0);
  check("Obergrenze 0,181 wie Stock", nah(f(300), 0.147876, 2e-5) && nah(L.kurve(0.05, 0.18)(300), 0.181) && nah(L.kurve(0.1, 0.2)(300), 0.2));
  check("nie negativ", L.kurve(0.0, 0.05)(150) === 0 && L.kurve(0.09, 0.02)(290) >= 0);
  check("Summe begrenzt −0,10 … +0,20", nah(L.summe(0.05, -0.02), 0.03) && L.summe(0.19, 0.1) === 0.2 && L.summe(0, -0.3) === -0.1);
  check("Materialpunkte: jede Korrektur der Liste hat eine Temperatur", L.WERTE.filter(w => w.id.startsWith("material_")).every(w => L.MATERIAL_TEMP[w.id.slice(9)] >= 200), Object.keys(L.MATERIAL_TEMP));
}
// 11) Erste-Schicht-Test aus der Seite = Ausgabe von kalibrierung/erste_schicht.py
{
  const cp = require("child_process"), os = require("os");
  const gen = path.join(__dirname, "..", "kalibrierung", "erste_schicht.py");
  const zug = L.TEST_ZUGABEN.join(",");
  const faelle = [
    {name: "PLA Fach C", o: {werkzeug: 2, duese: 220, bett: 50, kammer: 0, accel: 500, pa: 0, material: "PLA"}, arg: ["2", "220", "50", "0", "500", "0", "PLA", zug]},
    {name: "ASA Fach A mit Kammer", o: {werkzeug: 0, duese: 260, bett: 100, kammer: 55, accel: 2000, pa: 0.037, material: "ASA"}, arg: ["0", "260", "100", "55", "2000", "0.037", "ASA", zug]},
    {name: "PETG Fach D", o: {werkzeug: 3, duese: 240, bett: 70, kammer: 0, accel: 500, pa: 0, material: "PETG"}, arg: ["3", "240", "70", "0", "500", "0", "PETG", zug]},
    {name: "ASA mittel 45x60", o: {werkzeug: 0, duese: 260, bett: 100, kammer: 55, accel: 2000, pa: 0, material: "ASA", feld: [45, 60]}, arg: ["0", "260", "100", "55", "2000", "0", "ASA", zug, "45x60"]}]
    .concat(Object.entries(L.TEST_ARTEN).map(([k, a]) => ({name: "Testart " + k + " (" + a.zug.length + " Felder " + a.feld.join("x") + ")",
      o: {werkzeug: 1, duese: 220, bett: 50, kammer: 0, accel: 500, pa: 0, material: "PLA", feld: a.feld, zugaben: a.zug},
      arg: ["1", "220", "50", "0", "500", "0", "PLA", a.zug.join(","), a.feld.join("x")]})));
  let py = true;
  try { cp.execFileSync("python3", ["--version"], {stdio: "ignore"}); } catch (e) { py = false; }
  if (!py || !fs.existsSync(gen)) console.log("SKIP Vergleich mit erste_schicht.py (python3 bzw. Generator fehlt)");
  else for (const f of faelle) {
    const aus = path.join(os.tmpdir(), "k2-es-" + process.pid + ".gcode");
    cp.execFileSync("python3", ["-B", gen, aus].concat(f.arg), {stdio: "ignore"});
    const soll = fs.readFileSync(aus, "utf8"); fs.unlinkSync(aus);
    const ist = L.testGcode(f.o);
    let erste = -1;
    if (ist !== soll) { const p = soll.split("\n"), q = ist.split("\n"); erste = p.findIndex((z, i) => z !== q[i]); }
    check("Testdatei " + f.name + " = Generator (" + soll.split("\n").length + " Zeilen)", ist === soll,
      erste < 0 ? null : {zeile: erste + 1, soll: soll.split("\n")[erste], ist: ist.split("\n")[erste]});
  }
  const g = L.testGcode({werkzeug: 2, duese: 220, bett: 50, kammer: 0, accel: 500, pa: 0, material: "PLA"});
  const zeilen = g.split("\n");
  check("Testdatei: 5 Felder mit Z 0,14 … 0,26, Feld 3 unverändert", ["(Z 0.14)", "(Z 0.17)", "(Z 0.20)", "(Z 0.23)", "(Z 0.26)"].every(t => g.includes(t)) && g.includes("; Feld 3: Z-Zugabe +0.00 mm"));
  let xmin = 1e9, xmax = -1e9, ymin = 1e9, ymax = -1e9, zmin = 1e9, zmax = -1e9, esum = 0;
  for (const z of zeilen) { if (!z.startsWith("G1")) continue;
    for (const t of z.split(" ").slice(1)) { const v = Number(t.slice(1));
      if (t[0] === "X") { xmin = Math.min(xmin, v); xmax = Math.max(xmax, v); }
      if (t[0] === "Y") { ymin = Math.min(ymin, v); ymax = Math.max(ymax, v); }
      if (t[0] === "Z") { zmin = Math.min(zmin, v); zmax = Math.max(zmax, v); }
      if (t[0] === "E") esum += v; } }
  // erhabene Ziffer je Feld: zweite Schicht (Feld-Z + 0,2), innerhalb des Felds
  {
    let feld = 0, x = 0, y = 0, z = 0; const zif = {};
    for (const ln of zeilen) {
      if (ln.startsWith("EXCLUDE_OBJECT_START")) feld = Number(ln.split("_").pop());
      if (ln.startsWith("EXCLUDE_OBJECT_END")) feld = 0;
      if (!ln.startsWith("G1")) continue;
      let nx = x, ny = y, nz = z, hatE = false;
      for (const t of ln.split(" ").slice(1)) { const v = Number(t.slice(1));
        if (t[0] === "X") nx = v; if (t[0] === "Y") ny = v; if (t[0] === "Z") nz = v; if (t[0] === "E") hatE = true; }
      const zfeld = 0.2 + L.TEST_ZUGABEN[feld - 1];
      if (feld && hatE && nz > zfeld + 0.1) (zif[feld] = zif[feld] || []).push([x, y, nx, ny, nz]);
      x = nx; y = ny; z = nz;
    }
    const striche = {1: 2, 2: 5, 3: 5, 4: 4, 5: 5};
    check("Ziffer auf jedem Feld: Strichzahl 1–5 stimmt", [1, 2, 3, 4, 5].every(f => zif[f] && zif[f].length === striche[f] * 3), Object.keys(zif).map(f => zif[f].length));
    check("Ziffer liegt eine Schicht über dem Feld und im Feld", [1, 2, 3, 4, 5].every(f => { const xa = 17.5 + (f - 1) * 65, zf = 0.2 + L.TEST_ZUGABEN[f - 1];
      return zif[f].every(s => Math.abs(s[4] - (zf + 0.2)) < 1e-6 && Math.min(s[0], s[2]) >= xa + 5.9 && Math.max(s[0], s[2]) <= xa + 15 && Math.min(s[1], s[3]) >= 145.9 && Math.max(s[1], s[3]) <= 161); }));
  }
  check("Testdatei bleibt im Bett (X 0..345, Y 0..345) und Z 0,14..5", xmin >= 0 && xmax <= 345 && ymin >= 0 && ymax <= 345 && zmin >= 0.139 && zmax <= 5.001, [xmin, xmax, ymin, ymax, zmin, zmax]);
  check("Testdatei: Filament 1,5 bis 2,1 m", esum > 1500 && esum < 2100, esum);
  check("Testdatei: Start/Ende/Werkzeug/Material", zeilen.includes("START_PRINT EXTRUDER_TEMP=220 BED_TEMP=50") && zeilen.includes("T2") && zeilen.includes("END_PRINT") && zeilen.includes("; filament_type = PLA") && !g.includes("M191"));
  check("Vorgaben je Material vollständig und plausibel", L.WERTE.filter(w => w.id.startsWith("material_")).every(w => { const v = L.TEST_MATERIAL[w.id.slice(9)]; return v && v[0] >= 200 && v[0] <= 300 && v[1] >= 40 && v[1] <= 110 && v[2] >= 0 && v[2] <= 60; }));
  // jede Testart: Ziffer, Striche und Füllung bleiben im eigenen Feld und im Bett, Filament passt zur Fläche,
  // Stufen gleichmäßig um 0, mittleres Feld = unverändert
  for (const [k, ta] of Object.entries(L.TEST_ARTEN)) {
    const fe = ta.feld, nf = ta.zug.length;
    const gg = L.testGcode({werkzeug: 2, duese: 220, bett: 50, kammer: 0, accel: 500, pa: 0, material: "PLA", feld: fe, zugaben: ta.zug});
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, es = 0, feld = 0, ok = true, x = 0, y = 0, hoch = {};
    const links = 175 - (nf * fe[0] + (nf - 1) * 10) / 2, vorn = 180 - fe[1] / 2;
    for (const ln of gg.split("\n")) {
      if (ln.startsWith("EXCLUDE_OBJECT_START")) feld = Number(ln.split("_").pop());
      if (ln.startsWith("EXCLUDE_OBJECT_END")) feld = 0;
      if (!ln.startsWith("G1")) continue;
      let nx = x, ny = y, hatE = false, e = 0, nz = null;
      for (const t of ln.split(" ").slice(1)) { const v = Number(t.slice(1));
        if (t[0] === "X") nx = v; if (t[0] === "Y") ny = v; if (t[0] === "Z") nz = v; if (t[0] === "E") { hatE = true; e = v; } }
      if (feld && hatE) { es += e; x0 = Math.min(x0, nx); x1 = Math.max(x1, nx); y0 = Math.min(y0, ny); y1 = Math.max(y1, ny);
        const xa = links + (feld - 1) * (fe[0] + 10);
        if (nx < xa - 0.01 || nx > xa + fe[0] + 0.01 || ny < vorn - 10.01 || ny > vorn + fe[1] + 0.01) ok = false; }
      x = nx; y = ny;
    }
    check("Testart " + k + ": alles im eigenen Feld und im Bett (X " + x0.toFixed(1) + ".." + x1.toFixed(1) + ")", ok && x0 >= 5 && x1 <= 345 && y0 >= 5 && y1 <= 345, [x0, x1, y0, y1]);
    check("Testart " + k + ": Filament passt zur Fläche", Math.abs(es / (nf * fe[0] * fe[1] * 0.2 / 2.405) - 0.97) < 0.08, es);
    const mitte = (nf - 1) / 2, stufe = ta.zug[1] - ta.zug[0];
    check("Testart " + k + ": mittleres Feld 0, gleichmäßige Stufen, innerhalb ±0,10", nf % 2 === 1 && ta.zug[mitte] === 0 && ta.zug.every((z, i) => Math.abs(z - (i - mitte) * stufe) < 1e-9) && Math.abs(ta.zug[0]) <= 0.1 + 1e-9, ta.zug);
    check("Testart " + k + ": jede Feldnummer als Ziffer und Z-Kommentar vorhanden", ta.zug.every((z, i) => gg.includes("; Feld " + (i + 1) + ": Z-Zugabe ")) && !gg.includes("; Feld " + (nf + 1) + ":"));
  }
  check("Vorgabe der Auswahl = 5 große Felder (Reihenfolge der Testarten)", Object.keys(L.TEST_ARTEN)[0] === "5gross" && Object.keys(L.TEST_ARTEN).length === 4, Object.keys(L.TEST_ARTEN));
  check("Feld -> neue Korrektur (addiert auf den geltenden Wert, ±0,10)", L.neueKorrektur(0, 0.03) === 0.03 && L.neueKorrektur(0.03, -0.06) === -0.03 && L.neueKorrektur(-0.02, 0) === -0.02 && L.neueKorrektur(0.09, 0.06) === 0.1 && L.neueKorrektur(-0.08, -0.06) === -0.1);
}
check("braucht: altes Modul gesperrt, neues frei", W.recut_tries.braucht({k2_box: {}}) === false && W.recut_tries.braucht({k2_box: {recut_total: 0}}) === true);

console.log("ERGEBNIS: " + (fehler ? fehler + " FEHLER" : "ok") + " (" + ok + "/" + (ok + fehler) + " Prüfungen ok)");
process.exit(fehler ? 1 : 0);
