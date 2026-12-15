"use client";

import { createContext, useContext } from "react";
import { DEFAULT_CITY, type ServedCity } from "@/lib/served-cities";

/** Cidade que o cliente está vendo (vem do servidor, pelo cookie do seletor) */
const CityContext = createContext<ServedCity>(DEFAULT_CITY);

export function CityProvider({ city, children }: { city: ServedCity; children: React.ReactNode }) {
  return <CityContext.Provider value={city}>{children}</CityContext.Provider>;
}

export const useCity = () => useContext(CityContext);
