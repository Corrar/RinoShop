"use client";

import { useSyncExternalStore } from "react";

/**
 * "Store" externo sobre o localStorage para useSyncExternalStore:
 * snapshot estável (só muda quando o JSON muda), sincroniza entre abas
 * e nunca quebra em modo privado / sem storage.
 */
export type LocalStore<T> = {
  key: string;
  get: () => T;
  getServer: () => T;
  set: (next: T | ((prev: T) => T)) => void;
  remove: () => void;
  subscribe: (listener: () => void) => () => void;
};

function readRaw(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** As chaves guardadas no aparelho (ou na aba) que começam assim; storage bloqueado = nenhuma */
export function storedKeys(prefix: string, storage: () => Storage = () => window.localStorage): string[] {
  try {
    const s = storage();
    return Array.from({ length: s.length }, (_, i) => s.key(i)).filter((k): k is string => k !== null && k.startsWith(prefix));
  } catch {
    return [];
  }
}

export function createLocalStore<T>(key: string, fallback: T, parse: (value: unknown) => T | null): LocalStore<T> {
  let raw: string | null | undefined; // undefined = ainda não lido
  let value = fallback;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());

  function load() {
    const r = readRaw(key);
    if (r === raw) return;
    raw = r;
    if (!r) {
      value = fallback;
      return;
    }
    try {
      value = parse(JSON.parse(r)) ?? fallback;
    } catch {
      value = fallback;
    }
  }

  return {
    key,
    get() {
      if (typeof window === "undefined") return fallback;
      load();
      return value;
    },
    getServer: () => fallback,
    set(next) {
      load();
      const v = typeof next === "function" ? (next as (p: T) => T)(value) : next;
      const r = JSON.stringify(v);
      value = v;
      raw = r;
      try {
        window.localStorage.setItem(key, r);
      } catch {
        // sem storage ou cheio: vale só em memória. Lá ficou o texto antigo; sem anotar isso, a próxima leitura o traria de volta
        raw = readRaw(key);
      }
      emit();
    },
    remove() {
      value = fallback;
      raw = null;
      try {
        window.localStorage.removeItem(key);
      } catch {
        raw = readRaw(key);
      }
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      const onStorage = (e: StorageEvent) => {
        if (e.key === key || e.key === null) listener();
      };
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", onStorage);
      };
    },
  };
}

export function useLocalStore<T>(store: LocalStore<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.getServer);
}
