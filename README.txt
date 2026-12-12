# ORBIT Calendar V1.0

## Enthalten
- Eigenständige Kalender-App mit Monats-, Wochen- und Tagesansicht
- Termine erstellen, bearbeiten und in den Papierkorb verschieben
- Individuelle Terminfarben (Palette + freier Farbwähler)
- Ganztägige Termine
- Überlappende Termine nebeneinander mit proportionaler Dauer
- Tagesübersicht und Termin-Detailfenster
- Suche nach Titel, Ort und Notizen
- Wisch-Navigation, Heute-Button, Datumsnavigation
- Dunkel-/Hellmodus
- Lokale Speicherung im Browser auf diesem Gerät

## Installation / Update über GitHub Pages
1. ZIP entpacken.
2. `index.html`, `manifest.webmanifest`, `sw.js`, `icon-192.png`, `icon-512.png` in den Repository-Hauptordner hochladen und gleichnamige Dateien ersetzen.
3. Commit abwarten, bis GitHub Pages aktualisiert ist.
4. Website in Chrome öffnen und neu laden; falls die installierte App noch die alte Version zeigt, App vollständig schließen und erneut öffnen.

## Wichtige Hinweise
- Die App nutzt einen eigenen Speicherbereich `orbit_calendar_v1`. Vorhandene ORBIT-Vorgängerdaten unter `orbit_local_v1` werden nicht überschrieben.
- Diese V1.0 ist ein eigenständiges Kalender-Grundgerüst. Wiederholungen, echte Systembenachrichtigungen/Erinnerungen, Feiertagsdaten, Zeitzonen, Zeitraum-Markierungen und Backup-Wiederherstellung werden in späteren Versionen ergänzt.
- Lokale Browserdaten können verloren gehen, wenn Website-Daten gelöscht werden oder das Gerät verloren geht. Bis das Backup-Modul fertig ist, keine Website-Daten löschen.
