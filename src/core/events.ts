// Tiny typed event bus.

type Handler<T> = (payload: T) => void;

export interface GameEvents {
  inventoryChanged: void;
  itemPicked: { id: string; count: number };
  toast: { text: string; kind?: 'info' | 'good' | 'bad' };
  objectiveChanged: void;
  langChanged: void;
}

class Bus {
  private map = new Map<string, Set<Handler<unknown>>>();
  on<K extends keyof GameEvents>(k: K, h: Handler<GameEvents[K]>): () => void {
    if (!this.map.has(k)) this.map.set(k, new Set());
    this.map.get(k)!.add(h as Handler<unknown>);
    return () => this.map.get(k)!.delete(h as Handler<unknown>);
  }
  emit<K extends keyof GameEvents>(k: K, payload?: GameEvents[K]): void {
    this.map.get(k)?.forEach((h) => h(payload));
  }
}

export const events = new Bus();
