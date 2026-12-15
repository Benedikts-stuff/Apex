#!/bin/bash
# APEX - set the root server up for the game (once; running it again is safe and changes only what is missing or changed).
# As root, from a copy of the repo's server/ folder:
#   bash setup.sh <game host> <stats host> [<old game host> <old stats host>]
#     e.g.  bash setup.sh apex-moto.online stats.apex-moto.online apex.tablexai.de stats.tablexai.de
#   The old names (a move to a new domain): they send everyone to the new ones (301), the statistics site is renamed (its counts stay).
#   www.<game host> sends to <game host> when it is in the DNS.
# What it does (server/ANLEITUNG.md explains each step):
#   1. /etc/apex/apex.env, the secrets file (root only), with empty entries if it is not there yet - you fill it in yourself
#   2. a read-only deploy key for GitHub (/root/.ssh/apex_deploy) - you add its public half to the repo once
#   3. a sparse, shallow copy of the repo in /opt/apex/repo (only the game, api/ and server/)
#   4. /usr/local/sbin/apex-deploy and the timers apex-deploy (every 2 min) and apex-keepalive (daily Supabase ping)
#   5. a certificate for the hosts (certbot) and the nginx vhosts (server/nginx/apex.conf; apex-old.conf for the old names)
#   6. the first deploy: image and the two game containers (GoatCounter starts in 5, with its site and a random password in
#      /etc/apex/goatcounter-admin, and a read-only API key for the dashboard in /etc/apex/dashboard), all on 127.0.0.1
# It stops with a German note where it needs you (deploy key, secrets) - fix that and run it again.
set -euo pipefail
HOST=${1:?"Aufruf: bash setup.sh <spiel-host> <statistik-host>"}
STATS=${2:?"Aufruf: bash setup.sh <spiel-host> <statistik-host>"}
OLD_HOST=${3:-}
OLD_STATS=${4:-}
if [ -n "$OLD_HOST" ] && [ -z "$OLD_STATS" ]; then echo "Aufruf: bash setup.sh <spiel-host> <statistik-host> [<alter spiel-host> <alter statistik-host>]" >&2; exit 2; fi
HERE=$(cd "$(dirname "$0")" && pwd)
REPO=/opt/apex/repo
ETC=/etc/apex
GIT_URL=git@github.com:Benedikts-stuff/Apex.git
KEY=/root/.ssh/apex_deploy
say() { printf '\n== %s\n' "$*"; }
stop() { printf '\n>> %s\n' "$*" >&2; exit 2; }

[ "$(id -u)" = 0 ] || stop "Bitte als root ausführen."
for c in docker nginx certbot git curl flock; do command -v "$c" >/dev/null || stop "Es fehlt: $c"; done
docker compose version >/dev/null || stop "Es fehlt: docker compose"

say "1. Geheimnis-Datei $ETC/apex.env"
install -d -m 700 "$ETC"
if [ ! -f "$ETC/apex.env" ]; then
  install -m 600 /dev/null "$ETC/apex.env"
  cat > "$ETC/apex.env" <<'ENV'
# APEX - die Werte aus Vercel (Projekt -> Settings -> Environment Variables), unter denselben Namen. Nur root kann diese Datei lesen. Nie ins Repo.
APEX_SUPABASE_URL=
APEX_SUPABASE_SECRET_KEY=
# nicht geheim, aber nötig für die Lobbys (Realtime im Browser), /api/config gibt ihn aus:
APEX_SUPABASE_PUBLISHABLE_KEY=
# nur falls in Vercel gesetzt (sonst nimmt api/_chain.js den Secret Key, wie auf Vercel):
# APEX_CHAIN_SECRET=
ENV
  echo "angelegt (leer)"
else
  echo "schon da, bleibt wie sie ist"
fi
chmod 600 "$ETC/apex.env"

say "2. Deploy-Schlüssel für GitHub"
install -d -m 700 /root/.ssh
[ -f "$KEY" ] || ssh-keygen -q -t ed25519 -N '' -C "apex-deploy@$(hostname)" -f "$KEY"
# GitHub's published host key (docs.github.com, "GitHub's SSH key fingerprints"): pinned, not taken on trust
GH_ED25519='github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl'
grep -qF "$GH_ED25519" /root/.ssh/known_hosts 2>/dev/null || echo "$GH_ED25519" >> /root/.ssh/known_hosts
export GIT_SSH_COMMAND="ssh -i $KEY -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes"
if ! git ls-remote -q "$GIT_URL" HEAD >/dev/null 2>&1; then
  echo
  echo "Dieser Schlüssel muss einmal ins GitHub-Repo (Settings -> Deploy keys -> Add deploy key, Titel 'apex-server',"
  echo "'Allow write access' AUS lassen):"
  echo
  cat "$KEY.pub"
  stop "Danach setup.sh noch einmal starten."
fi
echo "GitHub erreichbar"

say "3. Repo-Kopie in $REPO (nur Spiel, api/, server/)"
if [ ! -d "$REPO/.git" ]; then
  install -d /opt/apex
  git clone -q --filter=blob:none --no-checkout --depth 1 --branch main "$GIT_URL" "$REPO"
fi
git -C "$REPO" config core.sshCommand "$GIT_SSH_COMMAND"
git -C "$REPO" sparse-checkout set --no-cone --stdin < "$HERE/sparse.txt"
git -C "$REPO" checkout -q main
echo "Stand: $(git -C "$REPO" log -1 --format='%h %s' | cut -c1-90)"
# started from the repo copy itself (bash /opt/apex/repo/server/setup.sh): first bring the copy to origin/main and run the newest
# setup.sh - run right after a push, before apex-deploy has fetched it, it was the old one (15.12.: the old names were not known yet)
if [ "$HERE" = "$REPO/server" ] && [ -z "${APEX_SETUP_FRESH:-}" ]; then
  git -C "$REPO" fetch -q --depth 1 origin main
  if [ "$(git -C "$REPO" rev-parse HEAD)" != "$(git -C "$REPO" rev-parse FETCH_HEAD)" ]; then
    git -C "$REPO" show FETCH_HEAD:server/sparse.txt | git -C "$REPO" sparse-checkout set --no-cone --stdin
    git -C "$REPO" reset -q --hard FETCH_HEAD
    echo "Repo-Kopie auf $(git -C "$REPO" log -1 --format=%h) gebracht, setup.sh startet neu"
    exec env APEX_SETUP_FRESH=1 bash "$REPO/server/setup.sh" "$@"
  fi
fi

say "4. Deploy-Skript und Timer"
install -m 755 "$HERE/deploy.sh" /usr/local/sbin/apex-deploy
install -m 644 "$HERE"/systemd/apex-*.service "$HERE"/systemd/apex-*.timer /etc/systemd/system/
systemctl daemon-reload

say "5. Zertifikat und nginx für $HOST und $STATS"
CERT=$HOST
NAMES=("$HOST" "$STATS")
if getent ahostsv4 "www.$HOST" >/dev/null 2>&1; then NAMES+=("www.$HOST"); fi      # (www only when the DNS has it, else certbot fails)
NEED=0
[ -f "/etc/letsencrypt/live/$CERT/fullchain.pem" ] || NEED=1
for n in "${NAMES[@]}"; do [ "$NEED" = 1 ] || openssl x509 -in "/etc/letsencrypt/live/$CERT/fullchain.pem" -noout -text | grep -q "DNS:$n\b" || NEED=1; done
if [ "$NEED" = 1 ]; then
  certbot certonly --nginx --non-interactive --keep-until-expiring --expand --cert-name "$CERT" $(printf -- '-d %s ' "${NAMES[@]}")
fi
echo "Zertifikat für: ${NAMES[*]}"
# the statistics site exists before nginx shows the stats host (GoatCounter's first-run form is open to anyone until then):
# a random password, only in a root-only file; change it after the first login
GC="docker compose -f $REPO/server/docker-compose.yml"
$GC up -d goatcounter
for _ in $(seq 1 30); do $GC exec -T goatcounter goatcounter db test >/dev/null 2>&1 && break; sleep 1; done
# a move: the statistics site gets the new name (the same site, its counts, users and API keys stay), never a second empty one
if [ -n "$OLD_STATS" ] && ! $GC exec -T goatcounter goatcounter db show site -find "$STATS" >/dev/null 2>&1 \
   && $GC exec -T goatcounter goatcounter db show site -find "$OLD_STATS" >/dev/null 2>&1; then
  $GC exec -T goatcounter goatcounter db update site -find "$OLD_STATS" -vhost "$STATS" >/dev/null
  $GC restart goatcounter >/dev/null
  for _ in $(seq 1 30); do $GC exec -T goatcounter goatcounter db test >/dev/null 2>&1 && break; sleep 1; done
  [ -f "$ETC/goatcounter-admin" ] && sed -i -e "s#$OLD_STATS#$STATS#g" "$ETC/goatcounter-admin"
  echo "Statistik-Seite umbenannt: $OLD_STATS -> $STATS (die Zählungen bleiben)"
fi
if ! $GC exec -T goatcounter goatcounter db show site -find "$STATS" >/dev/null 2>&1; then
  PW=$(openssl rand -base64 18)
  $GC exec -T goatcounter goatcounter db create site -vhost "$STATS" -user.email "admin@$STATS" -user.password "$PW" >/dev/null
  install -m 600 /dev/null "$ETC/goatcounter-admin"
  printf 'https://%s\nE-Mail: admin@%s\nPasswort: %s\n(nach dem ersten Login unter Einstellungen ändern)\n' "$STATS" "$STATS" "$PW" > "$ETC/goatcounter-admin"
  unset PW
  $GC restart goatcounter >/dev/null
  echo "Statistik-Seite angelegt, Zugang in $ETC/goatcounter-admin"
fi
# the dashboard's read-only API key (reads statistics and the site's settings, nothing else), made once, kept root-only. GoatCounter's
# command line knows no "read statistics" right yet, so it is added by its number (64; 8 = read sites).
install -d -m 700 "$ETC/dashboard"
DKEY="$ETC/dashboard/goatcounter-api-key"
if [ ! -s "$DKEY" ]; then
  GCU=$($GC exec -T goatcounter goatcounter db query -format csv "select u.user_id from users u join sites s on s.site_id = u.site_id where s.cname = '$STATS' order by u.user_id limit 1" | sed -n 2p | tr -d '\r')
  [ -n "$GCU" ] || stop "Kein GoatCounter-Konto für $STATS gefunden."
  $GC exec -T goatcounter goatcounter db create apitoken -name apex-dashboard -user "$GCU" -perm site_read >/dev/null
  $GC exec -T goatcounter goatcounter db query "update api_tokens set permissions = 72 where name = 'apex-dashboard'" >/dev/null
  install -m 600 /dev/null "$DKEY"
  $GC exec -T goatcounter goatcounter db query -format csv "select token from api_tokens where name = 'apex-dashboard' order by api_token_id desc limit 1" | sed -n 2p | tr -d '\r' > "$DKEY"
  [ -s "$DKEY" ] || stop "Der API-Schlüssel für das Dashboard ließ sich nicht anlegen."
  echo "API-Schlüssel für das Dashboard angelegt ($DKEY, nur root)"
fi
if curl -fs -o /dev/null --max-time 5 -H "Host: $STATS" -H @<(printf 'Authorization: Bearer %s\n' "$(cat "$DKEY")") "http://127.0.0.1:8660/api/v0/stats/total?start=$(date -u +%Y-%m-%d)T00:00:00Z"; then
  echo "Dashboard-Schlüssel: GoatCounter nimmt ihn an"
else
  echo "Achtung: GoatCounter nimmt den Dashboard-Schlüssel nicht an ($DKEY löschen und setup.sh noch einmal starten)"
fi
install -d -m 755 /var/cache/nginx/apex
chown www-data: /var/cache/nginx/apex
sed -e "s/__HOST__/$HOST/g" -e "s/__STATS__/$STATS/g" -e "s/__CERT__/$CERT/g" "$HERE/nginx/apex.conf" > /etc/nginx/sites-available/apex.conf
ln -sf /etc/nginx/sites-available/apex.conf /etc/nginx/sites-enabled/apex.conf
# the old names send to the new ones, with their own (old) certificate, which certbot keeps renewing
if [ -n "$OLD_HOST" ]; then
  OLDCERT=$OLD_HOST
  [ -f "/etc/letsencrypt/live/$OLDCERT/fullchain.pem" ] || stop "Kein Zertifikat für die alte Adresse $OLD_HOST gefunden (/etc/letsencrypt/live/$OLDCERT)."
  sed -e "s/__HOST__/$HOST/g" -e "s/__STATS__/$STATS/g" -e "s/__OLDHOST__/$OLD_HOST/g" -e "s/__OLDSTATS__/$OLD_STATS/g" -e "s/__OLDCERT__/$OLDCERT/g" \
    "$HERE/nginx/apex-old.conf" > /etc/nginx/sites-available/apex-old.conf
  ln -sf /etc/nginx/sites-available/apex-old.conf /etc/nginx/sites-enabled/apex-old.conf
  echo "Weiterleitung: $OLD_HOST -> $HOST, $OLD_STATS -> $STATS"
fi
nginx -t
systemctl reload nginx

say "6. Erster Start"
if ! grep -Eq '^(APEX_)?SUPABASE_(SECRET_KEY|SERVICE_ROLE_KEY)=.+' "$ETC/apex.env"; then
  stop "Noch leer: $ETC/apex.env. Bitte die Werte aus Vercel eintragen (nano $ETC/apex.env), dann setup.sh noch einmal starten."
fi
/usr/local/sbin/apex-deploy --force
systemctl enable --now apex-deploy.timer apex-keepalive.timer
systemctl start apex-keepalive.service && echo "Supabase-Ping: ok"

say "Fertig: https://$HOST"
docker compose -f "$REPO/server/docker-compose.yml" ps --format '{{.Name}}  {{.Status}}  {{.Ports}}'
echo "Statistik: https://$STATS - Anmeldung und Passwort: cat $ETC/goatcounter-admin (nur root)"
echo "Dashboard: https://$STATS/dashboard/ (nach der Anmeldung bei GoatCounter)"
[ -z "$OLD_HOST" ] || echo "Die alten Adressen $OLD_HOST und $OLD_STATS leiten auf die neuen weiter."
