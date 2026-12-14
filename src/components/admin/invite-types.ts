export type Invite = {
  url: string;
  expiresAt: string;
  name: string;
  phone: string;
  storeName: string;
  storeId: string;
  platform: string;
  reset?: boolean;
  /** A loja foi ligada a uma conta que já existia: o link só abre o login. */
  existingAccount?: boolean;
};

export type InviteState = { ok: boolean; message?: string; errors?: Record<string, string[]>; invite?: Invite } | null;
