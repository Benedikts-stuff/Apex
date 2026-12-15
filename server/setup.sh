#!/bin/bash
# APEX - set the root server up for the game (once; running it again is safe and changes only what is missing or changed).
# As root, from a copy of the repo's server/ folder:
#   bash setup.sh <game host> <stats host>          e.g.  bash setup.sh apex.tablexai.de stats.tablexai.de
# What it does (server/ANLEITUNG.md explains each step):
#   1. /etc/apex/apex.env, the secrets file (root only), with empty entries if it is not there yet - you fill it in yourself
#   2. a read-only deploy key for GitHub (/root/.ssh/apex_deploy) - you add its public half to the repo once
#   3. a sparse, shallow copy of the repo in /opt/apex/repo (only the game, api/ and server/)
#   4. /usr/local/sbin/apex-deploy and the timers apex-deploy (every 2 min) and apex-keepalive (daily Supabase ping)
#   5. a certificate for both hosts (certbot) and the nginx vhosts (server/nginx/apex.conf)
#   6. the first deploy: image and the two game containers (GoatCounter starts in 5, with its site and a random password in
#      /etc/apex/goatcounter-admin, and a read-only API key for the dashboard in /etc/apex/dashboard), all on 127.0.0.1
# It stops with a German note where it needs you (deploy key, secrets) - fix that and run it again.
set -euo pipefail
HOST=${1:?"Aufruf: bash setup.sh <spiel-host> <statistik-host>"}
STATS=${2:?"Aufruf: bash setup.sh <spiel-host> <statistik-host>"}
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

say "4. Deploy-Skript und Timer"
install -m 755 "$HERE/deploy.sh" /usr/local/sbin/apex-deploy
install -m 644 "$HERE"/systemd/apex-*.service "$HERE"/systemd/apex-*.timer /etc/systemd/system/
systemctl daemon-reload

say "5. Zertifikat und nginx für $HOST und $STATS"
CERT=$HOST
if [ ! -f "/etc/letsencrypt/live/$CERT/fullchain.pem" ] || ! openssl x509 -in "/etc/letsencrypt/live/$CERT/fullchain.pem" -noout -text | grep -q "DNS:$STATS"; then
  certbot certonly --nginx --non-interactive --keep-until-expiring --expand --cert-name "$CERT" -d "$HOST" -d "$STATS"
fi
# the statistics site exists before nginx shows the stats host (GoatCounter's first-run form is open to anyone until then):
# a random password, only in a root-only file; change it after the first login
GC="docker compose -f $REPO/server/docker-compose.yml"
$GC up -d goatcounter
for _ in $(seq 1 30); do $GC exec -T goatcounter goatcounter db test >/dev/null 2>&1 && break; sleep 1; done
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
