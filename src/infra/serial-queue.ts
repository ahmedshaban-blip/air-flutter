/**
 * One lane per key, so two writes to the same device card cannot interleave.
 *
 * The panel handlers all await a device command and then re-read the value; if
 * a second click starts before the first read finishes, the two writes race and
 * the state the panel shows belongs to neither.
 */
export class SerialQueue {
  private readonly tails = new Map<string, Promise<unknown>>();
  private readonly pending = new Map<string, number>();

  public run<T>(key: string, task: () => Promise<T>): Promise<T> {
    this.pending.set(key, (this.pending.get(key) ?? 0) + 1);
    const previous = this.tails.get(key) ?? Promise.resolve();
    const next = previous.then(task, task);
    const settled = next.then(
      value => {
        this.release(key);
        return value;
      },
      error => {
        this.release(key);
        throw error;
      }
    );
    // Keep the chain alive; the settled copy above is what callers await.
    this.tails.set(
      key,
      settled.then(
        () => undefined,
        () => undefined
      )
    );
    return settled;
  }

  public isBusy(key: string): boolean {
    return (this.pending.get(key) ?? 0) > 0;
  }

  private release(key: string): void {
    const remaining = (this.pending.get(key) ?? 1) - 1;
    if (remaining <= 0) {
      this.pending.delete(key);
      this.tails.delete(key);
    } else {
      this.pending.set(key, remaining);
    }
  }
}
