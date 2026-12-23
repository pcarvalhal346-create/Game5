# ATLANTIC RUSH '96

Jogo de corridas arcade 3D com estética de meados dos anos 90, passado numa costa atlântica fictícia.
Three.js + TypeScript + Vite. Toda a geometria, texturas e som são gerados por código: não há modelos, imagens nem músicas externas. Pista, carros, marcas e nomes são originais.

## Executar

Requer Node 22 ou superior.

```bash
npm install
npm run dev        # http://localhost:5173 (e o endereço na rede local)
npm run build      # verifica tipos e gera dist/
npm run preview    # serve dist/
npm test           # testes de pista, física, IA e corrida
npm run test:e2e   # teste no Chromium sobre dist/ (precisa do Playwright e de `npm run build`)
```

`npm run test:e2e -- desktop`, `-- race` ou `-- iphone` corre só uma parte. As capturas ficam em `screenshots/`.

## Controlos

| Ação | Teclado | Comando | Toque |
| --- | --- | --- | --- |
| Acelerar | W / ↑ | RT ou A | GÁS |
| Travar / marcha-atrás | S / ↓ | LT | TRAVÃO |
| Virar | A D / ← → | analógico esquerdo ou D-pad | arrastar à esquerda |
| Travão de mão / drift | Espaço | B ou RB | DRIFT (também acelera) |
| Câmara traseira / capô | C | Y | ◉ |
| Reposicionar | R | X | ↺ |
| Pausa | Esc | Start | ❚❚ |

**Drift:** entra rápido, vira e dá um toque no travão de mão. Mantém o acelerador e usa a direção para fechar ou abrir o ângulo; o jogo ajuda a contravirar.

## iPhone

Aloja `dist/` em HTTPS, abre no Safari e escolhe *Partilhar → Adicionar ao ecrã principal*. Abre em ecrã inteiro, com ícone e, depois da primeira visita, sem rede. O som só arranca após o primeiro toque; se não ouvires nada, vê se o interruptor de silêncio está desligado.

Para a App Store é preciso um Mac com Xcode e conta de programador Apple. O caminho natural é envolver `dist/` com o Capacitor; esse projeto nativo ainda não está incluído.

## Arquitetura

```
src/config/tuning.ts   todos os valores de condução, câmara, IA e corrida
src/core/              matemática, entrada, construtor de geometria
src/track/             traçado (Catmull-Rom), comprimento de arco, referenciais, superfícies
src/vehicle/           física, modelo do carro, animação e suspensão visual
src/ai/                linha de corrida e pilotos
src/race/              fases, voltas, pontos de passagem, classificação
src/world/             pista, túneis, ponte, terreno, cenário, texturas
src/camera/ audio/ ui/ effects/
src/game/Game.ts       liga os sistemas e contém o ciclo principal
```

- Simulação em passo fixo de 1/120 s, com interpolação no desenho.
- `track`, `vehicle/Vehicle`, `ai` e `race` não dependem do DOM nem do WebGL, por isso são testados em Node.
- O carro anda livremente em 2D sobre a superfície; a pista só fornece altura, inclinação, tipo de piso e barreiras.
- Vegetação, casas, barcos e sinais usam `InstancedMesh`; fumo, faíscas e marcas de pneus usam reservas de tamanho fixo.
- O modo RETRO desenha a cerca de 450 linhas e amplia sem suavizar. O modo NÍTIDA usa a resolução do ecrã.

## Limitações conhecidas

- A fluidez não foi medida numa placa gráfica nem num iPhone reais: o ambiente de teste só tem WebGL por software. Foi medido o custo de CPU por fotograma e o número de chamadas de desenho (`npm run test:e2e -- race`).
- Os três adversários usam o mesmo carro e um nível de dificuldade fixo.
- As colisões entre carros são simples (círculos com impulso) e não há danos.
- Sem sombras dinâmicas; os carros usam uma sombra desenhada.
- Sem música, só efeitos sonoros.
- Uma única pista, sem multijogador.
