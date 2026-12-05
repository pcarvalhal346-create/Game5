export enum State {
  MENU = 'MENU',
  READY = 'READY',
  PLAYING = 'PLAYING',
  PAUSED = 'PAUSED',
  GAME_OVER = 'GAME_OVER',
}

const TRANSITIONS: Record<State, State[]> = {
  [State.MENU]: [State.READY],
  [State.READY]: [State.PLAYING, State.MENU, State.PAUSED],
  [State.PLAYING]: [State.PAUSED, State.GAME_OVER],
  [State.PAUSED]: [State.PLAYING, State.READY, State.MENU],
  [State.GAME_OVER]: [State.READY, State.MENU],
};

export type StateListener = (next: State, prev: State) => void;

/** Finite state machine guarding the legal flow between game screens. */
export class GameState {
  private current: State = State.MENU;
  private listeners: StateListener[] = [];
  /** State to return to when un-pausing. */
  private resumeTo: State = State.PLAYING;
  /** Time spent in the current state (seconds). */
  elapsed = 0;

  get state(): State {
    return this.current;
  }

  is(s: State): boolean {
    return this.current === s;
  }

  can(next: State): boolean {
    return TRANSITIONS[this.current].includes(next);
  }

  set(next: State): boolean {
    if (next === this.current) return false;
    if (!this.can(next)) return false;
    const prev = this.current;
    if (next === State.PAUSED) this.resumeTo = prev;
    this.current = next;
    this.elapsed = 0;
    for (const l of this.listeners) l(next, prev);
    return true;
  }

  /** Resume from PAUSED into whatever state was paused. */
  resume(): boolean {
    if (this.current !== State.PAUSED) return false;
    return this.set(this.resumeTo);
  }

  onChange(fn: StateListener): void {
    this.listeners.push(fn);
  }
}
