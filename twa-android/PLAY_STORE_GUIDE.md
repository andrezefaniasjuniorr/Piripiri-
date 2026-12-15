# Publicar Piri Piri Chicken Tofo na Play Store (4 Passos)

Configuração do App:
- **Package**: `com.piripirichicken.tofo`
- **Domínio**: `piripirichickentofo.pages.dev`
- **Display**: `standalone` (sem barra do navegador)
- **Theme**: `#FF6B00` | **Background / Splash**: `#0A0A0A`

---

## Passo 1 — Publicar o Site Atualizado (`dist/`)
1. Corre `npm run build` para gerar a pasta `dist/` (inclui `manifest.json`, `service-worker.js`, ícones e `.well-known/assetlinks.json`).
2. Faz deploy da pasta `dist/` no Cloudflare Pages (`piripirichickentofo.pages.dev`).
3. Confirma que `https://piripirichickentofo.pages.dev/.well-known/assetlinks.json` e `https://piripirichickentofo.pages.dev/manifest.json` abrem sem erro 404.

---

## Passo 2 — Gerar o `.aab` (2 Opções)
- **Opção A (PWABuilder — Mais Rápida, sem instalar SDK)**:
  1. Abre `pwabuilder.com` e cola `https://piripirichickentofo.pages.dev`.
  2. Clica **Package for Stores → Android**.
  3. Confirma Package ID `com.piripirichicken.tofo`, Host `piripirichickentofo.pages.dev`, Theme `#FF6B00`, Background `#0A0A0A` e descarrega o pacote com o `.aab` e o `assetlinks.json`.
- **Opção B (Bubblewrap Local nesta pasta)**:
  1. Garante Node.js 18+ e JDK 17 instalados no teu computador.
  2. Executa `bash build-twa.sh` dentro de `/twa-android/`.
  3. O script gera `app-release-bundle.aab` e atualiza `../public/.well-known/assetlinks.json` com o teu SHA-256.

---

## Passo 3 — Validar Digital Asset Links (Sem Barra de URL)
1. Se usares **Play App Signing** na Play Console, copia também o **SHA-256 certificate fingerprint** de **Setup → App signing** na Play Console e adiciona em `public/.well-known/assetlinks.json` dentro de `sha256_cert_fingerprints`.
2. Faz novo deploy de `dist/` no Cloudflare Pages para garantir que o ficheiro online tem o SHA-256 exato da tua app assinada.
3. Testa no telemóvel: ao abrir a app Android instalada, não deve aparecer nenhuma barra de endereço do Chrome.

---

## Passo 4 — Submeter na Play Console
1. Cria a app **Piri Piri Chicken Tofo** na Play Console (categoria: *Food & Drink*, gratuita).
2. Carrega `app-release-bundle.aab` em **Production** (ou **Internal testing** para testar primeiro).
3. Preenche screenshots do telemóvel (menu dark, stock e checkout M-Pesa), ícone 512x512 (`public/pwa-512x512.png`) e descrição curta PT/EN:
   - **PT**: *Piri Piri Chicken Tofo — Pede frango na brasa, bebidas e combos na Praia do Tofo, Inhambane.*
   - **EN**: *Piri Piri Chicken Tofo — Order flame-grilled chicken, drinks, and combos in Tofo Beach, Mozambique.*
4. Envia para revisão e publica.
