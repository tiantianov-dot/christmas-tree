export type AppState =
  | 'IDLE'
  | 'ASSEMBLING'
  | 'IGNITING'
  | 'EXPLORING'
  | 'PHOTO_FOCUSED';

export interface AppEventMap {
  stateChange: { from: AppState; to: AppState };
  partyMode: { active: boolean };
  firstInteraction: undefined;
  photoSelect: { id: number };
  photoClose: undefined;
  tapRipple: { x: number; y: number };
}

type EventHandler<K extends keyof AppEventMap> = (payload: AppEventMap[K]) => void;

const ALLOWED_TRANSITIONS: Record<AppState, ReadonlyArray<AppState>> = {
  IDLE: ['ASSEMBLING'],
  ASSEMBLING: ['IGNITING', 'IDLE'],
  IGNITING: ['EXPLORING', 'IDLE'],
  EXPLORING: ['PHOTO_FOCUSED', 'IDLE'],
  PHOTO_FOCUSED: ['EXPLORING', 'IDLE'],
};

export class StateMachine {
  private currentState: AppState = 'IDLE';
  private listeners: { [K in keyof AppEventMap]?: Set<EventHandler<K>> } = {};
  private hasInteracted = false;

  public get state(): AppState {
    return this.currentState;
  }

  public get interacted(): boolean {
    return this.hasInteracted;
  }

  public is(state: AppState): boolean {
    return this.currentState === state;
  }

  public transition(next: AppState): boolean {
    if (next === this.currentState) return false;
    const allowed = ALLOWED_TRANSITIONS[this.currentState];
    if (!allowed.includes(next)) {
      return false;
    }
    const prev = this.currentState;
    this.currentState = next;
    this.emit('stateChange', { from: prev, to: next });
    return true;
  }

  public markFirstInteraction(): void {
    if (this.hasInteracted) return;
    this.hasInteracted = true;
    this.emit('firstInteraction', undefined);
  }

  public on<K extends keyof AppEventMap>(event: K, handler: EventHandler<K>): () => void {
    let set = this.listeners[event] as Set<EventHandler<K>> | undefined;
    if (!set) {
      set = new Set<EventHandler<K>>();
      this.listeners[event] = set as never;
    }
    set.add(handler);
    return () => this.off(event, handler);
  }

  public off<K extends keyof AppEventMap>(event: K, handler: EventHandler<K>): void {
    const set = this.listeners[event] as Set<EventHandler<K>> | undefined;
    set?.delete(handler);
  }

  public emit<K extends keyof AppEventMap>(event: K, payload: AppEventMap[K]): void {
    const set = this.listeners[event] as Set<EventHandler<K>> | undefined;
    if (!set) return;
    for (const handler of set) {
      handler(payload);
    }
  }
}
