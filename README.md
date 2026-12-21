# 100% Sigma Approved – Starterprojekt

Dieses Paket ist ein vorbereiteter Entwicklungsstart für deine private Android-Lernapp.

## Enthalten
- Android-App-Grundgerüst mit Jetpack Compose und dunklem Design
- Chat-Oberfläche für Sigma AI
- Lernmanager-Grundlogik (Wissensstand, Wiederholungsbedarf, Lernzeit-Vorschlag)
- Datenmodelle für Quiz, Test, LK und Klassenarbeit
- Kleiner Server als sichere Stelle für den KI-API-Aufruf

## Wichtig
Das ist noch keine fertige App und die KI-Antworten sind noch nicht live angeschlossen.
Der Android-Chat zeigt aktuell Demo-Antworten. Für echte KI-Antworten muss später ein KI-Anbieter
auf dem Server eingerichtet werden. Der geheime API-Schlüssel gehört **nur auf den Server**,
niemals in die Android-App und niemals in einen Chat.

## Projekt öffnen
1. Android Studio öffnen.
2. `android` als Projektordner öffnen.
3. Android Studio die Gradle-Synchronisierung durchführen lassen.
4. App auf einem Emulator oder Android-Gerät starten.

Für den Server:
1. Node.js installieren.
2. Im Ordner `server` `npm install` ausführen.
3. `.env.example` in `.env` kopieren. Für den Offline-Modus kann die Platzhalterzeile unverändert bleiben.
4. Für echte KI-Antworten einen eigenen API-Schlüssel in `.env` eintragen.
5. `npm start` ausführen.
6. Die Website unter `http://localhost:3000` öffnen.

Ohne API-Schlüssel bleiben Chat-Hilfestellungen, Lernpläne und Prüfungsgrundgerüste im Offline-Modus
verfügbar. Diese Offline-Antworten sind keine verlässlichen Fach-KI-Antworten und Prüfungsinhalte
sollten mit dem Unterrichtsmaterial abgeglichen werden. Mit API-Schlüssel werden Chat und
KI-Prüfungserstellung über den konfigurierten OpenAI-kompatiblen Anbieter ausgeführt.

Für die Android-App:
- Der Emulator erreicht den Server auf diesem Rechner standardmäßig über `http://10.0.2.2:3000`.
- Wenn du ein physisches Gerät verwendest, ersetze `SERVER_URL` in `MainActivity.kt` durch die LAN-IP
  deines Rechners (zum Beispiel `http://192.168.1.20:3000`). Der Server und das Gerät müssen im selben
  Netzwerk sein.
- Der Server muss vor dem Start der Android-App laufen. Ohne KI-Anbieter-Schlüssel funktionieren lokale
  Lernplan-Funktionen weiter, Chat und KI-geprüfte Funktionen melden jedoch `503`.

## Datenschutz / Berechtigungen
Kamera, Mikrofon, Dateien und Benachrichtigungen werden erst eingebaut, wenn Android-Berechtigungen
durch dich ausdrücklich erteilt werden. Cloud-Synchronisierung ist noch nicht aktiv.

## Einladungen und installierbare PWA

Die Website kann als installierbare PWA geöffnet werden. Accounts werden in Supabase Auth
dauerhaft gespeichert und sollten über **Authentication → Users → Invite user** eingeladen
werden. Nach einem Render-Neustart oder Deployment bleiben die Accounts daher erhalten.

Für Render müssen `SUPABASE_URL` und `SUPABASE_ANON_KEY` gesetzt sein. Der Server prüft den
Login zusätzlich über Supabase; es wird keine lokale Account-Liste gepflegt.
