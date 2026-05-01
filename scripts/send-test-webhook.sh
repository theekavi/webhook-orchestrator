#!/usr/bin/env bash
# Send a test webhook with valid HMAC signature.
# Usage: ./scripts/send-test-webhook.sh [order_id]

set -euo pipefail

SECRET="${WEBHOOK_SECRET_SHOPIFY:-change_me_to_random_long_string}"
ORDER_ID="${1:-order_$(date +%s)}"
TIMESTAMP=$(date +%s)
URL="${URL:-http://localhost:3000/webhooks/shopify}"

BODY=$(cat <<EOF
{
  "id": "${ORDER_ID}",
  "event": "order.created",
  "amount": 1500,
  "currency": "USD",
  "customer": { "email": "test@example.com" }
}
EOF
)

# Sign over: timestamp + "." + body
SIGNED_PAYLOAD="${TIMESTAMP}.${BODY}"
SIGNATURE=$(printf "%s" "$SIGNED_PAYLOAD" | openssl dgst -sha256 -hmac "$SECRET" -hex | awk '{print $2}')

echo "→ POST $URL"
echo "→ Order ID: $ORDER_ID"
echo

curl -sS -X POST "$URL" \
  -H "Content-Type: application/json" \
  -H "X-Webhook-Signature: $SIGNATURE" \
  -H "X-Webhook-Timestamp: $TIMESTAMP" \
  -d "$BODY" | jq . 2>/dev/null || echo
