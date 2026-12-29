# Skitouren-Radar

Private Web-App: Wo passen Neuschnee, Kälte, Wind und Sicht am Tourentag zusammen?

**App:** https://thilorek.github.io/skitouren-radar/

- `site/regionen.js`: Liste der Regionen und Bewertungshöhen
- `site/bewertung.js`: Rechenlogik und Schwellenwerte (`KURVEN`, `GEWICHTE`)
- `site/farben.js`: Farbskalen und Farbflächen der Karte
- `scripts/raster.py`: holt etwa alle 6 Stunden das Wetterraster für die Farbflächen
- `site/vorschlag.js`: Texte der Vorschläge
- `scripts/daten.py`: holt alle 3 Stunden Schweizer Stationsdaten und die Grenzen der Lawinenregionen
- Prognose, Stationen in Tirol und Lawinenstufen lädt der Browser bei jedem Öffnen direkt

GitHub stoppt den 3-Stunden-Abruf nach 60 Tagen ohne Änderung. Wieder einschalten: Actions > „Daten holen und veröffentlichen“ > Enable workflow.

Die Punktzahl bewertet nicht die Lawinengefahr. Maßgeblich ist der amtliche Lagebericht.
