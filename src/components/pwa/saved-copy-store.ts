"use client";

import { useSyncExternalStore } from "react";
import { savedCopyAt } from "@/lib/saved-copy";

const listeners = new Set<() => void>();
const read = () => savedCopyAt(document.documentElement.dataset.salvo);

/** A página aberta é uma cópia guardada? (quando foi salva, em ms) */
export const savedCopy = () => (typeof document === "undefined" ? null : read());

/** Os dados da tela já vieram da rede: deixou de ser cópia */
export function clearSavedCopy() {
  delete document.documentElement.dataset.salvo;
  listeners.forEach((l) => l());
}

export const useSavedCopy = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => null,
  );
