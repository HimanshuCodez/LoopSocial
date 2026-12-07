import type { Outgoing } from '../types';
type Dependencies = {
  load: (user: string) => Promise<Outgoing[]>;
  save: (user: string, entries: Outgoing[]) => Promise<void>;
  deliver: (entry: Outgoing, current: () => boolean) => Promise<void>;
  remove: (entry: Outgoing) => Promise<void>;
  sent: () => void;
};
/** Persistent, account-scoped queue. Assign the message ID once, before the first attempt. */
export class OutboxQueue {
  entries: Outgoing[] = [];
  owner: string | null = null;
  online = true;
  private draining = false;
  private writes: Promise<void> = Promise.resolve();
  private generation = 0;
  private listeners = new Set<() => void>();
  constructor(private deps: Dependencies) {}
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  snapshot = () => this.entries;
  private emit() {
    this.listeners.forEach((listener) => listener());
  }
  private persist() {
    const owner = this.owner,
      entries = [...this.entries];
    if (owner) this.writes = this.writes.catch(() => {}).then(() => this.deps.save(owner, entries));
    this.emit();
    return this.writes;
  }
  async open(owner: string | null) {
    const generation = ++this.generation;
    this.owner = owner;
    this.entries = [];
    this.emit();
    await this.writes.catch(() => {});
    if (!owner) return;
    const saved = await this.deps.load(owner);
    if (generation !== this.generation) return;
    this.entries = saved.filter((item) => item.owner === owner);
    this.emit();
    void this.flush();
  }
  setOnline(online: boolean) {
    this.online = online;
    if (online) void this.flush();
  }
  async add(entry: Outgoing) {
    if (entry.owner !== this.owner) throw new Error('Your session changed.');
    if (this.entries.length >= 50)
      throw new Error('Your outbox is full. Retry or discard messages first.');
    if (this.entries.some((item) => item.id === entry.id)) return;
    this.entries = [...this.entries, entry];
    await this.persist();
    void this.flush();
  }
  async retry(id: string) {
    this.entries = this.entries.map((entry) =>
      entry.id === id ? { ...entry, state: 'pending', error: undefined } : entry,
    );
    await this.persist();
    void this.flush();
  }
  async discard(id: string) {
    const entry = this.entries.find((item) => item.id === id);
    this.entries = this.entries.filter((item) => item.id !== id);
    await this.persist();
    if (entry) await this.deps.remove(entry);
  }
  async flush() {
    if (this.draining || !this.online || !this.owner) return;
    this.draining = true;
    try {
      // Re-read each iteration so entries added during a send are not stranded.
      while (this.online && this.owner) {
        const entry = this.entries.find((item) => item.state === 'pending');
        if (!entry) break;
        const generation = this.generation;
        const current = () => generation === this.generation && this.owner === entry.owner;
        try {
          await this.deps.deliver(entry, current);
          if (!current()) continue;
          this.entries = this.entries.filter((item) => item.id !== entry.id);
          await this.persist();
          await this.deps.remove(entry);
          this.deps.sent();
        } catch (error) {
          if (!current()) continue;
          this.entries = this.entries.map((item) =>
            item.id === entry.id
              ? {
                  ...item,
                  state: 'failed',
                  error: error instanceof Error ? error.message : 'Could not send. Please retry.',
                }
              : item,
          );
          await this.persist();
        }
      }
    } finally {
      this.draining = false;
    }
  }
}
