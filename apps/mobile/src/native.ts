/*
 * The page's side of Bridge.kt: requests are {id, method, params}, answers are
 * {id, result} or {id, error}, and events are {event, data}.
 */

export interface Port {
  postMessage(message: string): void;
  onmessage: ((event: { data: string }) => void) | null;
  /** Set by the iOS app; Android's port has none. */
  system?: 'ios';
}

declare global {
  interface Window {
    /** Provided by the Android or iOS app, to this app's own page only. */
    SortaNative?: Port;
  }
}

export interface Native {
  call<T>(method: string, params?: Record<string, unknown>): Promise<T>;
  on<T>(event: string, listener: (data: T) => void): () => void;
}

interface Waiting {
  resolve: (value: never) => void;
  reject: (error: Error) => void;
}

export function connect(port: Port): Native {
  let last = 0;
  const waiting = new Map<number, Waiting>();
  const listeners = new Map<string, Set<(data: never) => void>>();

  port.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (typeof message.event === 'string') {
      listeners.get(message.event)?.forEach((listener) => listener(message.data as never));
      return;
    }
    const request = waiting.get(message.id);
    if (!request) return;
    waiting.delete(message.id);
    if (typeof message.error === 'string') request.reject(new Error(message.error));
    else request.resolve(message.result as never);
  };

  return {
    call(method, params = {}) {
      const id = ++last;
      return new Promise((resolve, reject) => {
        waiting.set(id, { resolve, reject });
        port.postMessage(JSON.stringify({ id, method, params }));
      });
    },
    on(event, listener) {
      const set = listeners.get(event) ?? new Set();
      listeners.set(event, set.add(listener));
      return () => void set.delete(listener);
    },
  };
}
