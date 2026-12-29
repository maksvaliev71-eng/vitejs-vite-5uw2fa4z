#!/usr/bin/env bash
# Установка DraftHex на чистый сервер Ubuntu 22.04 или 24.04. Запускать от root:
#   curl -fsSL https://raw.githubusercontent.com/maksvaliev71-eng/vitejs-vite-5uw2fa4z/hosting/deploy/install.sh -o i.sh && bash i.sh
# Повторный запуск безопасен: настройки и ключи сохраняются.
set -euo pipefail

REPO="https://github.com/maksvaliev71-eng/vitejs-vite-5uw2fa4z.git"
BRANCH="${BRANCH:-hosting}"
NODE_VERSION="v22.13.1"
HOME_DIR=/opt/drafthex
ENV_FILE=/etc/drafthex.env

say() { printf '\n\033[1;32m%s\033[0m\n' "$*"; }
[ "$(id -u)" = 0 ] || { echo "Запусти от root"; exit 1; }

say "1/6 Программы"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq git curl ca-certificates xz-utils caddy >/dev/null

if [ "$(swapon --show --noheadings | wc -l)" = 0 ]; then
  say "Запас памяти для сборки"
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

say "2/6 Node.js"
if [ "$(/opt/node/bin/node -v 2>/dev/null || true)" != "$NODE_VERSION" ]; then
  case "$(uname -m)" in x86_64) ARCH=x64 ;; aarch64) ARCH=arm64 ;; *) echo "Неизвестный процессор"; exit 1 ;; esac
  FILE="node-$NODE_VERSION-linux-$ARCH.tar.xz"
  TMP="$(mktemp -d)"
  for BASE in https://nodejs.org/dist https://registry.npmmirror.com/-/binary/node; do
    curl -fsSL --connect-timeout 10 --max-time 180 "$BASE/$NODE_VERSION/$FILE" -o "$TMP/$FILE" && \
      curl -fsSL --connect-timeout 10 "$BASE/$NODE_VERSION/SHASUMS256.txt" -o "$TMP/sums" && \
      (cd "$TMP" && grep " $FILE\$" sums | sha256sum -c - >/dev/null) && break
    rm -f "$TMP/$FILE"
  done
  [ -s "$TMP/$FILE" ] || { echo "Node.js не скачался"; exit 1; }
  rm -rf /opt/node && mkdir -p /opt/node && tar -xJf "$TMP/$FILE" -C /opt/node --strip-components=1
  rm -rf "$TMP"
fi

say "3/6 Настройки"
id drafthex >/dev/null 2>&1 || useradd --system --create-home --home-dir "$HOME_DIR" --shell /usr/sbin/nologin drafthex
mkdir -p "$HOME_DIR/releases" && chown -R drafthex:drafthex "$HOME_DIR"
if [ ! -f "$ENV_FILE" ]; then
  echo "Вставь ключ Steam (на экране он не появится) и нажми Enter. Можно пропустить."
  read -rs STEAM_KEY < /dev/tty || STEAM_KEY=""
  umask 077
  printf 'NODE_ENV=production\nPORT=8080\nSTEAM_API_KEY=%s\n' "$STEAM_KEY" > "$ENV_FILE"
  umask 022
fi
printf 'BRANCH=%s\n' "$BRANCH" > /etc/drafthex.branch

say "4/6 Обновление сайта"
cat > /usr/local/bin/drafthex-update <<'UPD'
#!/usr/bin/env bash
# Берёт новую версию из GitHub, собирает рядом и включает, только если она отвечает.
set -euo pipefail
export PATH=/opt/node/bin:$PATH HOME=/opt/drafthex
. /etc/drafthex.branch
D=/opt/drafthex
exec 9>/run/drafthex-update.lock; flock -n 9 || exit 0
# 9>&- : запущенные программы не должны удерживать замок обновления
as() { runuser -u drafthex -- env PATH="$PATH" HOME="$HOME" "$@" 9>&-; }
free_port() { local p; p="$(ss -ltnpH 'sport = :8099' 2>/dev/null | grep -oP 'pid=\K[0-9]+' | sort -u || true)"; [ -z "$p" ] || { kill $p 2>/dev/null || true; sleep 1; }; }
[ -d "$D/repo" ] || as git clone -q --bare "$1" "$D/repo"
as git --git-dir="$D/repo" fetch -q --force "$1" "+refs/heads/$BRANCH:refs/heads/$BRANCH"
NEW="$(as git --git-dir="$D/repo" rev-parse "refs/heads/$BRANCH")"
[ "$(basename "$(readlink "$D/current" 2>/dev/null || true)")" = "$NEW" ] && exit 0
[ -f "$D/bad-$NEW" ] && exit 0
R="$D/releases/$NEW"
fail() { echo "Версия $NEW не подошла: $1. Работает прежняя."; rm -rf "$R"; as touch "$D/bad-$NEW"; exit 1; }
rm -rf "$R"; as mkdir -p "$R"
as git --git-dir="$D/repo" --work-tree="$R" checkout -q -f "$NEW" -- .
cd "$R"
as npm install --no-audit --no-fund --loglevel=error || as npm install --no-audit --no-fund --loglevel=error --registry=https://registry.npmmirror.com || { rm -rf "$R"; echo "Пакеты не скачались, попробую позже"; exit 1; }
as npm run build || fail "сборка"
as npm install --no-save --no-audit --no-fund --loglevel=error sharp || echo "sharp не установился: картинки пойдут без сжатия"
free_port
# напрямую, без функции: иначе kill остановит только обёртку, а пробный сервер останется висеть
runuser -u drafthex -- env PATH="$PATH" HOME="$HOME" PORT=8099 node server/index.js 9>&- & PID=$!
OK=0; for _ in $(seq 20); do sleep 1; curl -fsS http://127.0.0.1:8099/healthz >/dev/null 2>&1 && curl -fsS http://127.0.0.1:8099/ -H 'Host: test' | grep -q 'id="root"' && { OK=1; break; }; done
kill "$PID" 2>/dev/null || true; wait "$PID" 2>/dev/null || true
free_port
[ "$OK" = 1 ] || fail "сервер не ответил"
ln -sfn "$R" "$D/next" && mv -Tf "$D/next" "$D/current"
systemctl restart drafthex
ls -1dt "$D"/releases/* | tail -n +4 | xargs -r rm -rf
echo "Включена версия $NEW"
UPD
chmod 755 /usr/local/bin/drafthex-update

cat > /etc/systemd/system/drafthex.service <<UNIT
[Unit]
Description=DraftHex
After=network-online.target
[Service]
User=drafthex
WorkingDirectory=$HOME_DIR/current
EnvironmentFile=$ENV_FILE
ExecStart=/opt/node/bin/node server/index.js
Restart=always
RestartSec=2
NoNewPrivileges=yes
ProtectSystem=full
PrivateTmp=yes
[Install]
WantedBy=multi-user.target
UNIT
cat > /etc/systemd/system/drafthex-update.service <<UNIT
[Unit]
Description=DraftHex: новая версия из GitHub
[Service]
Type=oneshot
TimeoutStartSec=1200
ExecStart=/usr/local/bin/drafthex-update $REPO
UNIT
cat > /etc/systemd/system/drafthex-update.timer <<'UNIT'
[Timer]
OnBootSec=2min
OnUnitInactiveSec=2min
[Install]
WantedBy=timers.target
UNIT

say "5/6 Адрес и защищённое соединение"
cat > /etc/caddy/Caddyfile <<'CADDY'
# Сертификаты Caddy получает сам, как только домен начинает вести на этот сервер.
www.draft-hex-dota.ru, draft-hex-dota.ru, new.draft-hex-dota.ru {
	reverse_proxy 127.0.0.1:8080
}
http:// {
	reverse_proxy 127.0.0.1:8080
}
CADDY

say "6/6 Первая сборка, это несколько минут"
systemctl daemon-reload
systemctl enable -q drafthex
# прошлая установка могла оставить пробный сервер, который держит замок
OLD="$(ss -ltnpH 'sport = :8099' 2>/dev/null | grep -oP 'pid=\K[0-9]+' | sort -u || true)"
[ -z "$OLD" ] || { kill $OLD || true; sleep 2; }
rm -f /run/drafthex-update.lock
/usr/local/bin/drafthex-update "$REPO"
systemctl enable -q --now drafthex-update.timer
systemctl enable -q caddy && systemctl restart caddy

IP="$(curl -fsS4 --max-time 5 https://ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}')"
say "Готово. Сайт открывается по адресу http://$IP"
