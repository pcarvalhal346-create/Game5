# Checklist de lançamento — ECHO BAT

## 1. Código e qualidade
- [ ] `npm ci && npm run build && npm test` sem erros
- [ ] `npm run test:e2e` passa (smoke no Chromium)
- [ ] Subir `version` em `package.json`. `scripts/android-setup.mjs` deriva o `versionCode` (`1.2.3` → `10203`).
- [ ] Confirmar que `AdManager` não usa `MockAdProvider` em produção, ou que os anúncios estão desativados

## 2. Testes em dispositivos reais (obrigatório)
- [ ] Android de gama baixa (2–3 GB RAM, Mali/Adreno antigo): o modo *Auto* mantém ~50–60 FPS?
- [ ] Android de gama alta, ecrã 120 Hz
- [ ] Ecrã com notch / punch-hole: o HUD respeita as safe areas?
- [ ] Botão voltar: painel → fecha; jogo → pausa; pausa → menu; menu → sai
- [ ] Ir para segundo plano a meio da partida pausa o jogo e o som
- [ ] Vibração liga/desliga
- [ ] Música/efeitos liga/desliga; som retoma depois de uma chamada
- [ ] Limpar a cache da app (não os dados): o progresso mantém-se (backup em Preferences)
- [ ] Idioma do sistema PT → jogo em PT; EN → jogo em EN
- [ ] Primeira execução: tutorial aparece; *Repetir tutorial* funciona
- [ ] 30 min seguidos sem aquecimento excessivo nem fugas de memória

## 3. Equilíbrio
- [ ] 5–10 jogadores novos: a primeira partida passa os 5 portões? Média de 3–6 partidas até ~10 portões?
- [ ] Ajustar `DIFFICULTY` em `src/core/Config.ts` se for preciso; o teste do bot tem de continuar a passar

## 4. Build Android
- [ ] Node 24+ (`npx cap` exige-o)
- [ ] `npm run cap:android` (build, sync e patches)
- [ ] `npx @capacitor/assets generate --android` (ícones e splash a partir de `resources/`)
- [ ] Android Studio: criar ou usar uma keystore de upload, **guardar cópia segura** e nunca a pôr no git
- [ ] *Build → Generate Signed Bundle* → AAB de release
- [ ] Ativar *Play App Signing*

## 5. Play Console
- [ ] Alojar `docs/PRIVACY.md` num URL público e preencher o URL da política
- [ ] Ficha da loja com os textos de `docs/STORE_LISTING.md`
- [ ] Capturas de ecrã reais (2–8) + feature graphic
- [ ] Questionários *Data safety* e *Content rating*
- [ ] Público-alvo 13+
- [ ] Teste fechado (≥12 testadores durante 14 dias, se a conta for pessoal recente) → produção

## 6. Monetização (quando ativar)
- [ ] Implementar `AdProvider` com `@capacitor-community/admob` (IDs de teste primeiro)
- [ ] Consentimento UMP (RGPD) antes do primeiro anúncio
- [ ] `PurchaseProvider` com Google Play Billing (remover anúncios, skins premium)
- [ ] Atualizar a política de privacidade e o *Data safety*
