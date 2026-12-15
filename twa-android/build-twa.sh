#!/usr/bin/env bash
set -euo pipefail

# Build Android TWA (.apk + .aab) for Piri Piri Chicken Tofo
# Requirements on local machine: Node.js 18+, JDK 17, Android SDK (via Bubblewrap auto-setup)

cd "$(dirname "$0")"

KEYSTORE="./android.keystore"
ALIAS="piripiritofo"

if ! command -v npx >/dev/null 2>&1; then
  echo "Erro: Node.js / npx não encontrado."
  exit 1
fi

if [ ! -f "$KEYSTORE" ]; then
  echo "A gerar keystore de assinatura em $KEYSTORE..."
  keytool -genkeypair -v \
    -keystore "$KEYSTORE" \
    -alias "$ALIAS" \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000
fi

echo "A inicializar / atualizar projeto Android TWA via Bubblewrap..."
npx --yes @bubblewrap/cli update --manifest=./twa-manifest.json || \
npx --yes @bubblewrap/cli init --manifest=https://piripirichickentofo.pages.dev/manifest.json

echo "A compilar APK e AAB (Android App Bundle para Play Store)..."
npx --yes @bubblewrap/cli build

echo "A extrair SHA-256 do keystore para /.well-known/assetlinks.json..."
SHA256=$(keytool -list -v -keystore "$KEYSTORE" -alias "$ALIAS" | grep -E "SHA256:|SHA-256:" | head -n 1 | awk '{print $NF}')

if [ -n "$SHA256" ]; then
  cat > ../public/.well-known/assetlinks.json <<EOF
[
  {
    "relation": ["delegate_permission/common.handle_all_urls"],
    "target": {
      "namespace": "android_app",
      "package_name": "com.piripirichicken.tofo",
      "sha256_cert_fingerprints": [
        "$SHA256"
      ]
    }
  }
]
EOF
  echo "assetlinks.json atualizado com SHA-256: $SHA256"
  echo "IMPORTANTE: Faz rebuild (npm run build) e publica a pasta dist/ no Cloudflare Pages!"
else
  echo "Aviso: Não foi possível ler o SHA-256 automaticamente. Atualiza public/.well-known/assetlinks.json manualmente."
fi

echo "Concluído! O ficheiro .aab está em ./app-release-bundle.aab"
