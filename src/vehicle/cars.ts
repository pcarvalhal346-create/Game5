/** The garage: how each car drives. Bodies are built in CarModel. Multipliers of TUNING.vehicle. */
export interface CarSpec { id: CarId; name: string; text: string; power: number; top: number; grip: number; nitro: number }
export type CarId = 'vaga' | 'farol' | 'maresia' | 'sardinha' | 'corvo' | 'raio' | 'fado';
export const CARS: readonly CarSpec[] = [
  { id: 'vaga', name: 'VAGA', text: 'Supercarro equilibrado. Bom em tudo.', power: 1, top: 1, grip: 1, nitro: 1 },
  { id: 'farol', name: 'FAROL', text: 'GT de motor à frente. Agarra mais nas curvas.', power: 0.95, top: 0.98, grip: 1.05, nitro: 0.9 },
  { id: 'maresia', name: 'MARESIA', text: 'Protótipo. O mais rápido nas retas, custa a arrancar.', power: 0.93, top: 1.13, grip: 0.99, nitro: 0.8 },
  { id: 'sardinha', name: 'SARDINHA', text: 'Pequeno e nervoso. Arranca bem e enche o nitro depressa.', power: 1.1, top: 0.93, grip: 0.98, nitro: 1.4 },
  { id: 'corvo', name: 'CORVO', text: 'Ano 2096. Cunha elétrica: voa nas retas, exige mão nas curvas.', power: 1.02, top: 1.09, grip: 0.96, nitro: 0.95 },
  { id: 'raio', name: 'RAIO', text: 'Ano 2096. Cabina de vidro e nitro que nunca acaba.', power: 1.05, top: 0.97, grip: 0.99, nitro: 1.25 },
  { id: 'fado', name: 'FADO', text: 'Ano 2096. Aço dobrado, colado à estrada.', power: 0.97, top: 1, grip: 1.04, nitro: 0.95 },
];
/** Bar lengths for the garage screen, 0..1. */
export const carStats = (c: CarSpec): Array<[string, number]> => [
  ['VELOCIDADE', 0.6 + (c.top - 1) * 2.6], ['ACELERAÇÃO', 0.6 + (c.power - 1) * 2.6], ['ADERÊNCIA', 0.6 + (c.grip - 1) * 4], ['NITRO', 0.6 + (c.nitro - 1) * 0.8],
];

/** Workshop choices; purely visual. Each value is an index into its list. */
export const TUNING_PARTS = {
  wing: ['ORIGINAL', 'GT', 'DUPLA', 'DISCRETA'],
  rims: ['TURBINA', 'ESTRELA', 'RAIOS', 'DISCO', 'ANEL DE LUZ'],
  neon: ['DESLIGADO', 'CIANO', 'ROXO', 'LARANJA', 'VERDE', 'VERMELHO'],
  look: ['LISTRA', 'RASGO', 'LISO'],
  finish: ['BRILHANTE', 'MATE', 'CROMADO'],
} as const;
export type Part = keyof typeof TUNING_PARTS;
export type Tune = Record<Part, number>;
export const PART_NAMES: Record<Part, string> = { wing: 'ASA', rims: 'JANTES', neon: 'NÉON', look: 'DECORAÇÃO', finish: 'PINTURA' };
export const STOCK: Tune = { wing: 0, rims: 0, neon: 1, look: 1, finish: 0 };
