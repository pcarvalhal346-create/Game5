# ECHO BAT

Jogo arcade mobile em **Three.js + TypeScript + Vite**. Controlas um pequeno morcego numa caverna quase às escuras: cada toque dá-lhe um impulso **e** emite uma onda de ecolocalização que revela o cenário durante uns instantes.

Tudo é procedural: geometria, texturas (em shaders GLSL), partículas e áudio (Web Audio API). Não há imagens, sons, servidores nem APIs externas. O jogo funciona offline.

---

## Requisitos

- Node.js 20 ou superior (testado com Node 22)
- Para exportar para Android: Android Studio, com Android SDK e JDK 17 ou superior

## Instalação e execução

```bash
npm install      # instala as dependências
npm run dev      # servidor de desenvolvimento (http://localhost:5173, também acessível na rede local)
npm run build    # typecheck + build de produção em dist/
npm run preview  # serve o build de produção
npm test         # testes unitários e de simulação (Vitest)
```

Para testar num telemóvel durante o desenvolvimento, abre o endereço de rede que o `npm run dev` mostra (por exemplo `http://192.168.1.20:5173`), com o telemóvel na mesma rede Wi-Fi.

### Controlos

| Plataforma | Ação |
|---|---|
| Mobile | Tocar em qualquer zona livre do ecrã |
| Desktop | Clique do rato ou **Espaço** / **↑** / **W** |
| Pausa | Botão ⏸, **Esc** ou **P**. O jogo também pausa sozinho quando perde o foco. |
| Game over | **RETRY**, ou **Espaço** para reiniciar logo |

---

## Exportar para Android (Capacitor)

O projeto já inclui `capacitor.config.ts` (appId `com.echobat.game`, `webDir: dist`).

```bash
npm run build
npx cap add android        # só na primeira vez: cria a pasta android/
npx cap sync android       # copia dist/ para o projeto nativo
npx cap open android       # abre no Android Studio
```

Atalhos: `npm run cap:sync` faz build + sync e `npm run cap:android` faz build + sync + abre o Android Studio.

Ajustes recomendados depois do `cap add android`, em `android/app/src/main/AndroidManifest.xml`, na `<activity>` principal:

```xml
android:screenOrientation="portrait"
android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode"
android:hardwareAccelerated="true"
```

Para vibração em todos os dispositivos, garante que existe `<uses-permission android:name="android.permission.VIBRATE" />`. O jogo usa `navigator.vibrate`, que a WebView do Android suporta.

Para gerar o APK ou AAB de publicação: Android Studio → *Build → Generate Signed Bundle / APK*.

---

## Arquitetura

```
src/
├── main.ts                     Arranque, deteção de WebGL, service worker (web)
├── core/
│   ├── GameEngine.ts           Orquestrador: renderer, loop, estados, eventos → feedback
│   ├── GameState.ts            Máquina de estados MENU/READY/PLAYING/PAUSED/GAME_OVER
│   ├── Simulation.ts           Núcleo determinístico de uma partida (sem Three.js)
│   ├── Config.ts               Todas as constantes de afinação (física, dificuldade, eco…)
│   ├── Events.ts / Random.ts   Emissor de eventos tipado, PRNG com seed, ruído
├── systems/
│   ├── PhysicsSystem.ts        Integração com timestep fixo (120 Hz) + colisões
│   ├── Collision.ts            Distâncias com sinal: círculo, cápsula, polígono convexo
│   ├── PlayerController        (BatBody em PhysicsSystem.ts) estado físico do morcego
│   ├── ProceduralGenerator.ts  Geração de obstáculos com percursos sempre possíveis
│   ├── ObstacleManager.ts      Pool de obstáculos, spawn/reciclagem, movimento
│   ├── ObstacleTypes.ts        Tipos de dados (peças, colliders, pickups)
│   ├── EchoSystem.ts           Ondas de ecolocalização → uniforms GLSL + contactos
│   ├── EnvironmentManager.ts   Paredes, parallax, lago, nevoeiro, poeira, biomas
│   ├── ParticleSystem.ts       Partículas CPU num único draw call (sem alocações)
│   ├── ScoreManager.ts         Pontuação e estatísticas da partida
│   ├── ComboSystem.ts          Perfect Flight, multiplicador, Echo Combo, Super Echo
│   ├── InputManager.ts         Toque/rato/teclado unificados
│   └── PerformanceManager.ts   Presets de qualidade + resolução adaptativa
├── render/
│   ├── Materials.ts            Uniforms partilhados + fábrica de materiais
│   ├── ObstacleRenderer.ts     InstancedMesh por tipo de peça (~25 draw calls no total)
│   ├── CameraRig.ts            Câmara amortecida + screen shake por "trauma"
│   └── PostFX.ts               Bloom (só emissivos HDR) + distorção das ondas + vinheta
├── shaders/                    GLSL: common, world, background, water, fog, echoRing, dust, particle, post
├── models/
│   ├── BatModel.ts             Morcego procedural com asas articuladas e expressões
│   └── ProceduralGeometry.ts   Estalactites, colunas, cristais, rochas, teias, criaturas…
├── biomes/biomes.ts            Dark Hollow, Crystal Abyss, Fungal Kingdom, Frozen Depths,
│                               Infernal Core, Ancient Ruins, Void (definidos só como dados)
├── audio/AudioManager.ts       Áudio 100% procedural + reverb de caverna por convolução
├── progression/
│   ├── SaveManager.ts          Persistência versionada em localStorage
│   ├── ProgressionManager.ts   Moeda, desbloqueios, conquistas, estatísticas
│   ├── DailyChallenge.ts       Desafio diário gerado a partir da data (seed)
│   └── catalog.ts              Skins, cores de onda, rastos, conquistas
├── ads/AdManager.ts            Interfaces AdMob/compras + MockAdProvider (só dev)
└── ui/UIManager.ts             Interface DOM: menu, HUD, pausa, game over, loja, definições
```

### Princípios

- **Simulação separada da apresentação.** `Simulation` (física, obstáculos, pontuação, combos) não importa Three.js nem o DOM. O renderer espelha-a através de hooks (`ObstacleRenderHooks`). Por isso a jogabilidade é testável em Node.
- **Timestep fixo.** A física corre a 120 Hz com acumulador. A posição do morcego é interpolada para o render, por isso o comportamento é igual a 30, 60 ou 144 FPS.
- **Percursos sempre possíveis.** O gerador limita a variação vertical entre corredores consecutivos com base na velocidade, no espaçamento e na taxa de subida/descida do morcego, e soma a amplitude dos obstáculos móveis. Um bot de pesquisa (`tests/bot.ts`) completa 140 portões em 24 seeds e em todos os biomas.
- **Hitbox justa.** O raio de colisão do morcego é 0,26 contra um raio visual de cerca de 0,42. Os colliders dos obstáculos ficam ligeiramente dentro da geometria visível.
- **Sem alocações no loop.** Pools de obstáculos, slots de instâncias, partículas em arrays fixos e vetores temporários reutilizados.

### Ecolocalização (GLSL)

Cada onda é um `vec4` (origem, raio, intensidade) num array de uniforms partilhado por **todos** os materiais. Em cada fragmento:

- a **frente da onda** (gaussiana em torno do raio) produz um contorno luminoso, reforçado por fresnel nas arestas;
- a **zona já atravessada** continua iluminada e apaga-se de forma exponencial com o tempo desde a passagem;
- um ruído ondula ligeiramente a frente da onda;
- as camadas profundas recebem a onda mais tarde e mais fraca.

As ondas expandem com *ease-out* e desaparecem suavemente, sem estroboscópio. Uma passagem final de pós-processamento refrata subtilmente o ecrã à volta de cada frente de onda. Há sempre uma silhueta mínima (`uSilhouette`) para o jogo ser difícil sem ser injusto. Quando a onda toca numa peça, o `EchoSystem` emite partículas e um "ping" sonoro.

### Biomas

Um bioma é só um conjunto de dados em `biomes.ts`: paleta, estilo de partículas, brilho das veias, ambiente sonoro, pesos dos tipos de obstáculo e variantes de geometria. Durante uma partida a caverna muda de bioma a cada 22 portões, com uma transição suave de paleta e de som. Cada bioma alcançado fica desbloqueado como ponto de partida (*Style → Biomes*). A dificuldade depende só do número de portões, por isso escolher outro bioma não dá vantagem.

### Qualidade e performance

| Preset | Pixel ratio máx. | Pós-processamento | Partículas |
|---|---|---|---|
| Low | 1.0 | não (vinheta em CSS) | 45% |
| Medium | 1.5 | bloom a 40% | 75% |
| High | 2.0 | bloom a 50% | 100% |

O modo **Auto** escolhe o preset a partir do dispositivo e ajusta a resolução em tempo real: baixa o pixel ratio se ficar abaixo de ~48 FPS e desce de preset se for preciso. A perda de contexto WebGL é tratada: o jogo pausa e, quando o contexto volta, recompila os materiais e reconstrói o pós-processamento.

---

## Monetização (preparada, não ativa)

`AdManager` define as interfaces `AdProvider` e `PurchaseProvider` e as regras de exibição:

- rewarded: **segunda oportunidade** (uma vez por partida) e **duplicar cristais**;
- interstitial ocasional: nunca nas primeiras 4 partidas, no mínimo 5 partidas e 3 minutos entre anúncios, nunca depois de "remover anúncios";
- compra para remover anúncios e skins cosméticas premium (sem qualquer vantagem de jogo).

Em desenvolvimento só existe o `MockAdProvider`. Mostra um ecrã claramente marcado como **"MOCK · DEV ONLY · NOT A REAL AD"** e não faz pedidos de rede. Para integrar o AdMob, implementa `AdProvider` com, por exemplo, `@capacitor-community/admob` e passa-o ao `AdManager` em `GameEngine.ts`.

---

## Testes

`npm test` corre:

- primitivas de colisão (círculo, cápsula, polígono, offsets móveis);
- determinismo da física e da geração (mesma seed dá o mesmo percurso, base do desafio diário);
- corredores livres e dentro da caverna em 400 portões, em todas as fases do movimento;
- introdução progressiva dos tipos de obstáculo e curva de dificuldade monótona;
- **bot autopiloto** que completa 140 portões em 24 seeds;
- combos, multiplicador e Super Echo;
- persistência (dados corrompidos, merge de saves antigos, reset);
- progressão (recorde, conquistas, loja, biomas, desafio diário);
- política de anúncios.
