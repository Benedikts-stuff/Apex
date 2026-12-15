# APEX auf dem eigenen Server

So läuft APEX ohne Vercel auf deinem Root-Server: was wo liegt, wie du es einrichtest und was du im Alltag brauchst.

## Was wo läuft

```
Browser ──HTTPS──> nginx (Zertifikat von certbot)
                    ├─ apex-moto.online        -> Spiel-Container a (127.0.0.1:8650) und b (127.0.0.1:8651)
                    │    (www.apex-moto.online -> apex-moto.online)
                    │    └─ /count             -> GoatCounter (127.0.0.1:8660)
                    ├─ stats.apex-moto.online  -> GoatCounter (Statistik-Seite mit Login)
                    │    └─ /dashboard/        -> Statistik-Dashboard (127.0.0.1:8661), hell, nur mit GoatCounter-Login
                    └─ apex.tablexai.de, stats.tablexai.de (die Übergangsadressen) -> leiten auf die neuen weiter
Spiel-Container ──> Supabase (wie bisher, dieselbe Datenbank)
```

- **Der Spiel-Container** (`server/server.js`) liefert die Spieldateien aus und führt die 8 API-Funktionen aus `api/` aus, unverändert wie auf Vercel.
  - Die Dateien werden beim Bauen einmal komprimiert (aus ~33 MB werden ~22 MB).
  - Ein Zeit-Check (`api/run.js`) läuft in einem eigenen Thread. Er hält nichts anderes auf und darf bis zu 60 s brauchen.
- **Zwei Container (a und b):** Ein Update startet erst a neu, dann b. nginx schickt die Anfragen solange an den anderen. Es gibt also keine Pause.
- **Alle Ports hören nur auf 127.0.0.1.** Von außen erreichbar ist nur nginx (80/443).
- **Geheimnisse** stehen nur in `/etc/apex/apex.env` (nur root kann sie lesen), nie im Repo.

## Einrichten (einmal)

1. **Den Ordner `server/` auf den Server kopieren** (vom Mac aus, im Repo):
   ```bash
   scp -r server root@tablexai.de:/root/apex-setup
   ```
2. **Das Skript starten:**
   ```bash
   ssh root@tablexai.de bash /root/apex-setup/setup.sh apex-moto.online stats.apex-moto.online
   ```
   Beim ersten Mal hält es an zwei Stellen an. Danach startest du es einfach noch einmal.
   - **Deploy-Schlüssel:** Das Skript zeigt einen Schlüssel (`ssh-ed25519 …`). Trag ihn auf GitHub ein: Repo → Settings → Deploy keys → Add deploy key, Titel `apex-server`. „Allow write access“ bleibt **aus**. Damit kann der Server das Repo nur lesen.
   - **Geheimnisse:** Öffne `/etc/apex/apex.env` mit `nano /etc/apex/apex.env` und trag die Werte aus Vercel ein (Projekt → Settings → Environment Variables), **unter denselben Namen wie dort** (`api/_lib.js` liest sie mit und ohne `APEX_`):
     - `APEX_SUPABASE_URL`
     - `APEX_SUPABASE_SECRET_KEY` (oder `APEX_SUPABASE_SERVICE_ROLE_KEY`)
     - `APEX_SUPABASE_PUBLISHABLE_KEY`: nicht geheim, aber die Lobbys brauchen ihn.
     - `APEX_CHAIN_SECRET` nur, wenn er in Vercel steht. Sonst nimmt der Server den Secret Key, wie auf Vercel.
3. **Fertig, wenn das Skript „Fertig: https://apex-moto.online“ meldet.**
   - Zugang zur Statistik: `cat /etc/apex/goatcounter-admin`
   - Nach dem ersten Login das Passwort ändern (Settings → Password) und gern auch die E-Mail.

`setup.sh` darf jederzeit noch einmal laufen. Es ändert nur, was fehlt oder sich geändert hat.

## Im Alltag

- **Updates kommen von selbst.** Alle 2 Minuten schaut der Server, ob es auf `main` etwas Neues gibt. Wenn ja, baut er es und startet es (dauert 1–2 Minuten, ohne Pause). Ein Push auf `main` ist also wie bisher bei Vercel nach ein paar Minuten live.
- **Was gerade läuft:**
  ```bash
  cat /var/lib/apex/live
  ```
  ```bash
  docker compose -f /opt/apex/repo/server/docker-compose.yml ps
  ```
- **Protokoll der Updates:**
  ```bash
  journalctl -u apex-deploy -n 50
  ```
- **Protokoll des Spiel-Servers:**
  ```bash
  docker compose -f /opt/apex/repo/server/docker-compose.yml logs --tail 100 apex-a apex-b
  ```
- **Sofort neu bauen** (z. B. nach einer Änderung an `/etc/apex/apex.env`):
  ```bash
  apex-deploy --force
  ```
- **Zurück auf die Version davor:** Der Server behält die letzten 3 Versionen.
  - `docker image ls apex` zeigt sie.
  - Dann `docker tag apex:<kurze-id> apex:live && docker compose -f /opt/apex/repo/server/docker-compose.yml up -d apex-a apex-b` (ein Container nach dem anderen ist hier nicht nötig).
  - Antwortet eine neue Version nicht, geht `apex-deploy` von selbst auf die alte zurück.
- **Supabase wach halten:** Ein Timer fragt einmal am Tag die Bestenliste direkt aus der Datenbank ab. Ein Gratis-Projekt schläft sonst nach etwa 7 ruhigen Tagen ein. Prüfen:
  ```bash
  systemctl list-timers apex-keepalive
  ```
  ```bash
  journalctl -u apex-keepalive -n 5
  ```

## Cache und Kompression

- **Mit `?v=` geladen** (alles, was `index.html` lädt, auch die Bikes und Welten): Der Browser behält es ein Jahr. Eine neue Version hat ein neues `?v=` und ist damit eine neue Adresse. Das ist dieselbe Regel wie in `vercel.json`.
- **`index.html`, Impressum, Datenschutz, Credits:** werden jedes Mal neu gefragt (`no-cache`). Unverändert antwortet der Server mit 304 ohne Inhalt.
- **Kompression:** Brotli, wenn der Browser es kann, sonst gzip. Die Spieldateien werden beim Bauen einmal mit der stärksten Stufe gepackt, nicht bei jedem Besuch. Die API-Antworten packt der Server beim Senden.
- **nginx merkt sich** die Bestenlisten und die Wochenliste 10 s lang, die Geister einen Tag (wie das CDN von Vercel). Das spart Supabase-Anfragen, wenn viele gleichzeitig spielen.

## Statistik (GoatCounter)

- **Was gezählt wird:** ein Besuch der Spielseite mit Herkunft (Reddit, ein Forum …), Land, Browser, Betriebssystem, Bildschirmbreite und Sprache.
- **Was nicht passiert:** keine Cookies, nichts im localStorage, keine IP-Adresse in der Datenbank. Damit ein Besucher an einem Tag nur einmal zählt, hält GoatCounter IP und Browser-Kennung bis zu 8 Stunden im Speicher und verknüpft sie mit einer zufälligen Nummer. Danach ist beides weg. Kein Cookie-Banner nötig.
- **Wo:** https://stats.apex-moto.online (Login, siehe oben). Das Spiel zählt über seine eigene Adresse (`/count`). Kein Dritter bekommt etwas.
- **Lokal** (localhost) wird nicht gezählt.
- **Das nginx-Protokoll** schreibt nur gekürzte Adressen (IPv4 ohne den letzten Teil) und keine Query-Strings. Debian löscht es nach 14 Tagen.

## Statistik-Dashboard

Die helle Kachel-Ansicht der Statistik: **https://stats.apex-moto.online/dashboard/**

- **Was es ist:** ein eigenes kleines Projekt im Repo (`goatcounter-dashboard/`, mit eigener README, später als eigenes GitHub-Projekt gedacht). Es läuft als Container `dashboard` neben GoatCounter.
- **Wer es sieht:** nur wer bei GoatCounter angemeldet ist. Das Dashboard fragt GoatCounter, ob der Login-Cookie gilt. Ohne Login zeigt es nur „Bitte anmelden“ und holt keine Zahlen. Ein zweites Passwort gibt es nicht.
- **Woher die Zahlen kommen:** aus der GoatCounter-API, mit einem Schlüssel, der nur lesen darf (Statistik und Seiten-Einstellungen). `setup.sh` legt ihn einmal an und speichert ihn in `/etc/apex/dashboard/goatcounter-api-key` (nur root). Der Schlüssel bleibt auf dem Server, der Browser bekommt nur die fertigen Zahlen.
- **Was gezählt wird, ändert sich nicht:** Das Dashboard liest nur, was GoatCounter schon hat. Es lädt nichts von fremden Servern (keine Schriften, keine CDNs).
- **Zeitzone:** Europe/Berlin (in `server/docker-compose.yml`).
- **Neuer Schlüssel** (z. B. wenn du den alten in GoatCounter unter Settings → API gelöscht hast):
  ```bash
  rm /etc/apex/dashboard/goatcounter-api-key && bash /opt/apex/repo/server/setup.sh apex-moto.online stats.apex-moto.online
  ```
- **Protokoll:**
  ```bash
  docker compose -f /opt/apex/repo/server/docker-compose.yml logs --tail 50 dashboard
  ```
- **Updates** kommen wie beim Spiel von selbst mit jedem Push auf `main`.

## Eigene Domain

Seit 15.12.2026: **apex-moto.online** (bei IONOS). A-Einträge für `apex-moto.online`, `www.apex-moto.online` und `stats.apex-moto.online` auf `159.195.35.97`, kein AAAA.

**Der Umzug (einmal):**
```bash
bash /opt/apex/repo/server/setup.sh apex-moto.online stats.apex-moto.online apex.tablexai.de stats.tablexai.de
```
- Holt ein Zertifikat für die drei neuen Namen.
- Benennt die GoatCounter-Seite um (`stats.tablexai.de` -> `stats.apex-moto.online`). Zählungen, Login und der Dashboard-Schlüssel bleiben. Den GoatCounter-Login musst du auf der neuen Adresse einmal neu eingeben.
- Die alten Adressen leiten weiter (`server/nginx/apex-old.conf`, mit dem alten Zertifikat, das certbot weiter erneuert).
- Der Browser speichert den Spieler pro Adresse. Darum ist die alte Spielseite eine winzige Seite: Sie liest den Spieler, den dieser Browser dort hat, und geht mit dem Übertragungs-Link des Spiels (`#me=…`) zur neuen Adresse. Das Spiel fragt dort „Spieler übernehmen?“. Einstellungen und lokale Geister bleiben auf der alten Adresse.

Danach `setup.sh` immer mit den vier Namen starten (oder mit den zwei neuen; die Weiterleitung bleibt dann, wie sie ist). `tablexai.de` ist bis 23.11.2027 bezahlt. Solange soll die Weiterleitung bleiben.

## Lokal testen (am Mac)

- `node server/test.js` startet den Server gegen eine nachgebaute Supabase. Der Test prüft:
  - Dateien und Cache-Regeln;
  - jede API-Antwort im Vergleich zum direkten Aufruf wie auf Vercel;
  - eine echte Fahrt, die der Server nachfährt;
  - das 4,5-MB-Limit;
  - dass ein Zeit-Check nichts anderes aufhält.
- `node server/server.js` startet das Spiel auf http://127.0.0.1:8650 (ohne Datenbank, die Bestenliste antwortet dann 503).
- `APEX_SERVE=node node tools/ui/<check>.check.mjs` lässt die UI-Checks über diesen Server laufen statt über `serve.py`.
