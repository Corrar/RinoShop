import { useState } from "react";

type Errors = Record<string, string[] | undefined>;

/** Erros da última resposta do servidor, menos os dos campos que já mudaram. `done`: todos já foram mexidos, e o aviso geral pode sair */
export function useLiveErrors(errors: Errors | undefined) {
  const [seen, setSeen] = useState(errors);
  const [changed, setChanged] = useState<readonly string[]>([]);
  if (seen !== errors) {
    setSeen(errors);
    setChanged([]);
  }
  const names = Object.keys(errors ?? {});
  return {
    err: (name: string) => (changed.includes(name) ? undefined : errors?.[name]),
    clear: (...fields: string[]) => setChanged((all) => (fields.every((f) => all.includes(f)) ? all : [...all, ...fields])),
    done: names.length > 0 && names.every((n) => changed.includes(n.split(".")[0])),
  };
}
