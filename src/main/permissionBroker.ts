// Richieste che aspettano una risposta dell'utente: permessi e domande.
import { randomUUID } from 'node:crypto';
import type { AppStore } from './store';
import type { Attention, AttentionKind } from '../shared/types';

interface Pending {
  attention: Attention;
  resolve: (option: string) => void;
}

export class PermissionBroker {
  private pending = new Map<string, Pending>();

  constructor(private store: AppStore) {}

  /** Mostra una richiesta e aspetta la scelta dell'utente (o l'annullamento). */
  ask(
    kind: Extract<AttentionKind, 'permesso' | 'domanda'>,
    title: string,
    body: string,
    options: string[],
    extra: Partial<Attention> = {},
    signal?: AbortSignal,
  ): Promise<string> {
    const id = randomUUID();
    const attention: Attention = { id, kind, title, body, options, ...extra };
    return new Promise<string>((resolve) => {
      const done = (opt: string) => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        this.store.removeAttention(id);
        resolve(opt);
      };
      this.pending.set(id, { attention, resolve: done });
      signal?.addEventListener('abort', () => done('__annullato__'), { once: true });
      this.store.pushAttention(attention);
    });
  }

  answer(id: string, option: string): boolean {
    const p = this.pending.get(id);
    if (!p) return false;
    if (!p.attention.options.includes(option) && option !== '__annullato__' && !option.startsWith('__testo__:')) return false;
    p.resolve(option);
    return true;
  }

  /** Annulla tutte le richieste di un thread, o tutte. */
  cancelAll(threadId?: string): void {
    for (const p of [...this.pending.values()]) if (!threadId || p.attention.threadId === threadId) p.resolve('__annullato__');
  }

  get count(): number {
    return this.pending.size;
  }
}
