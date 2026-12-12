// Avanzamento calcolato dalla lista TodoWrite di Claude.

export interface Todo {
  content?: string;
  activeForm?: string;
  status?: 'pending' | 'in_progress' | 'completed' | string;
}

/** 0..1 se la lista ha elementi, altrimenti null (avanzamento ignoto). */
export function todoProgress(todos: Todo[] | null | undefined): number | null {
  if (!todos || !todos.length) return null;
  const done = todos.filter((t) => t.status === 'completed').length;
  const doing = todos.some((t) => t.status === 'in_progress') ? 0.5 : 0;
  return Math.min(1, (done + doing) / todos.length);
}

/** Testo dell'attività in corso, se c'è. */
export function currentTodo(todos: Todo[] | null | undefined): string | null {
  const t = todos?.find((x) => x.status === 'in_progress');
  return t ? (t.activeForm || t.content || null) : null;
}

export function todosFromInput(input: unknown): Todo[] | null {
  if (input && typeof input === 'object' && Array.isArray((input as { todos?: unknown }).todos)) {
    return (input as { todos: Todo[] }).todos;
  }
  return null;
}

export type StepStatus = 'done' | 'doing' | 'todo';

/** Passi della richiesta (dalla lista TodoWrite) per l'anello di avanzamento. */
export function stepsFromTodos(todos: Todo[] | null | undefined): { label: string; status: StepStatus }[] | null {
  if (!todos || !todos.length) return null;
  return todos.slice(0, 24).map((t) => ({
    label: shortLabel(t.content || t.activeForm || '', 36),
    status: t.status === 'completed' ? 'done' : t.status === 'in_progress' ? 'doing' : 'todo',
  }));
}

/** Etichetta breve per il grafo: prime parole, senza punteggiatura finale. */
export function shortLabel(text: string, max = 32): string {
  const s = text.replace(/\s+/g, ' ').trim().replace(/[.,;:!?]+$/, '');
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const sp = cut.lastIndexOf(' ');
  return (sp > max * 0.5 ? cut.slice(0, sp) : cut).trim() + '…';
}
