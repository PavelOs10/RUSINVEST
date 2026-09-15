#!/bin/bash
set -euo pipefail

DOMAIN="rusinvestcargo.ru"
APP_DIR="/opt/rusinvest-online"
NGINX_SITE="/etc/nginx/sites-available/rusinvestcargo.ru.conf"

echo "==> Checking DNS..."
RESOLVED=$(dig @8.8.8.8 +short "${DOMAIN}" A | head -1)
if [ -z "${RESOLVED}" ]; then
  echo "ERROR: ${DOMAIN} не резолвится. Добавьте A-запись ${DOMAIN} -> IP сервера."
  exit 1
fi
echo "DNS ${DOMAIN} -> ${RESOLVED}"

echo "==> Obtaining SSL certificate..."
CERT_DOMAINS=(-d "${DOMAIN}")
if dig @8.8.8.8 +short "www.${DOMAIN}" A | grep -q .; then
  CERT_DOMAINS+=(-d "www.${DOMAIN}")
fi

certbot certonly --webroot -w /var/www/certbot \
  "${CERT_DOMAINS[@]}" \
  --non-interactive --agree-tos --email "admin@${DOMAIN}" \
  --no-eff-email

echo "==> Enabling HTTPS nginx config..."
cp "${APP_DIR}/deploy/nginx/rusinvestcargo.ru.ssl.conf" "${NGINX_SITE}"
ln -sf "${NGINX_SITE}" /etc/nginx/sites-enabled/rusinvestcargo.ru.conf
rm -f /etc/nginx/sites-enabled/rusivestcargo.ru.conf 2>/dev/null || true
nginx -t
systemctl reload nginx

echo "==> Updating app environment for HTTPS..."
sed -i 's|^NEXT_PUBLIC_APP_URL=.*|NEXT_PUBLIC_APP_URL=https://'"${DOMAIN}"'|' "${APP_DIR}/.env"
grep -q '^COOKIE_SECURE=' "${APP_DIR}/.env" || echo 'COOKIE_SECURE=true' >> "${APP_DIR}/.env"
sed -i 's|^COOKIE_SECURE=.*|COOKIE_SECURE=true|' "${APP_DIR}/.env"
cd "${APP_DIR}"
docker compose -f docker-compose.yml -f docker-compose.prod.yml --env-file .env up -d --force-recreate app

echo "==> Setting up auto-renewal..."
systemctl enable certbot.timer
systemctl start certbot.timer

echo "==> SSL configured for https://${DOMAIN}"
