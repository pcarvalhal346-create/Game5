# ATLANTIC RUSH '96

Jogo de corridas arcade 3D com duas pistas fictícias: a costa atlântica ao pôr do sol e NEO ALFAMA 2096, uma cidade cyberpunk à chuva.
Three.js + TypeScript + Vite. Toda a geometria, texturas e som são gerados por código: não há modelos, imagens nem músicas externas. Pista, carros, marcas e nomes são originais.

## Executar

Requer Node 22 ou superior.

```bash
npm install
npm run dev        # http://localhost:5173 (e o endereço na rede local)
npm run build      # verifica tipos e gera dist/
npm run preview    # serve dist/
npm test           # testes de pista, física, IA e corrida
npm run test:play  # quatro pilotos simulados jogam corridas pelo teclado, nas duas pistas
npm run test:e2e   # teste no Chromium sobre dist/ (precisa do Playwright e de `npm run build`)
```

`npm run test:e2e -- desktop`, `-- race`, `-- race-city`, `-- city` ou `-- iphone` corre só uma parte. As capturas ficam em `screenshots/`.

## Controlos

| Ação | Teclado | Comando | Toque |
| --- | --- | --- | --- |
| Acelerar | W / ↑ | RT ou A | automático |
| Travar / marcha-atrás | S / ↓ | LT | TRAVÃO |
| Virar | A D / ← → | analógico esquerdo ou D-pad | arrastar à esquerda |
| Travão de mão / drift | Espaço | B ou RB | DRIFT |
| Nitro | Shift ou N (manter) | LB | NITRO (um toque) |
| Câmara traseira / capô | C | Y | ◉ |
| Reposicionar | R | X | ↺ |
| Pausa | Esc | Start | ❚❚ |

**Drift:** entra rápido, vira e dá um toque no travão de mão. Mantém o acelerador e usa a direção para fechar ou abrir o ângulo; o jogo ajuda a contravirar.

**Nitro:** enche com drifts, ultrapassagens, razias, acrobacias, garrafas e no cone de ar de outro carro. Um segundo toque na zona amarela dá nitro perfeito; dois toques com o depósito cheio, uma onda de choque. Os rivais também o usam.

**Derrubes:** bate num rival com o nitro ligado ou em pleno 360° e ele sai da pista. Em NORMAL e DIFÍCIL eles também se atiram a ti.

**Trânsito (cidade):** passar rente a um veículo dá nitro; bater-lhe com nitro atira-o pelo ar; bater-lhe sem nitro custa um terço da velocidade.

**Garagem:** VAGA, FAROL, MARESIA e SARDINHA, mais os futuristas CORVO (velocidade), RAIO (nitro) e FADO (aderência), com cores e peças de tuning. Todos podem ganhar em NORMAL.

## iPhone

Joga-se sempre na horizontal: com o telemóvel ao alto, ou com a rotação bloqueada, o jogo desenha-se deitado e basta virar o aparelho.

Aloja `dist/` em HTTPS, abre no Safari e escolhe *Partilhar → Adicionar ao ecrã principal*. Abre em ecrã inteiro, com ícone e, depois da primeira visita, sem rede. O som só arranca após o primeiro toque; se não ouvires nada, vê se o interruptor de silêncio está desligado.

Para a App Store é preciso um Mac com Xcode e conta de programador Apple. O caminho natural é envolver `dist/` com o Capacitor; esse projeto nativo ainda não está incluído.

## Arquitetura

```
src/config/tuning.ts   todos os valores de condução, câmara, IA e corrida
src/core/              matemática, entrada, construtor de geometria
src/track/             dados das duas pistas (layout.ts), traçado (Catmull-Rom), comprimento de arco, referenciais, superfícies
src/vehicle/           física, modelo do carro, animação e suspensão visual
src/ai/                linha de corrida e pilotos
src/race/              fases, voltas, pontos de passagem, classificação, trânsito, ataques dos rivais
src/render/            céu, materiais, pós-processamento, níveis de qualidade
src/world/             costa (pista, ponte, terreno, cenário), city/ (estrada molhada, torres, néon, chuva), trânsito
src/camera/ audio/ ui/ effects/
src/game/Game.ts       liga os sistemas e contém o ciclo principal
```

- Simulação em passo fixo de 1/120 s, com interpolação no desenho.
- `track`, `vehicle/Vehicle`, `ai` e `race` não dependem do DOM nem do WebGL, por isso são testados em Node.
- O carro anda livremente em 2D sobre a superfície; a pista só fornece altura, inclinação, tipo de piso e barreiras.
- Vegetação, casas, barcos e sinais usam `InstancedMesh`; fumo, faíscas e marcas de pneus usam reservas de tamanho fixo.
- Imagem: materiais PBR com reflexos do céu, sombras do sol, bloom, desfoque de velocidade e curva de filme.
- GRÁFICOS em AUTO começa em ALTA no computador e MÉDIA no telemóvel, e baixa a resolução e depois o nível se passar de 20 ms por fotograma.
- O jogador tem uma ajuda de condução suave (`assist*` em `tuning.ts`); os rivais não. O drift só entra com o travão de mão.

## Limitações conhecidas

- A fluidez não foi medida numa placa gráfica nem num iPhone reais: o ambiente de teste só tem WebGL por software. Foi medido o custo de CPU por fotograma e o número de chamadas de desenho (`npm run test:e2e -- race`).
- As colisões entre carros são simples (círculos com impulso) e não há danos.
- As sombras do sol só existem perto do carro (cerca de 100 m) e os reflexos mostram o céu, não os outros carros.
- Sem música, só efeitos sonoros.
- Sem multijogador nem campeonato.
