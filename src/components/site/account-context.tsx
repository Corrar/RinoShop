"use client";

import { createContext, useContext } from "react";

/** id da conta logada (null = sem login), para as telas de endereço saberem de quem é o aparelho */
const AccountContext = createContext<string | null>(null);

export function AccountProvider({ userId, children }: { userId: string | null; children: React.ReactNode }) {
  return <AccountContext.Provider value={userId}>{children}</AccountContext.Provider>;
}

export const useAccountId = () => useContext(AccountContext);
