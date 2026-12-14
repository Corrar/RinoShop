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
  /** vaga do projeto piloto (1 a 10), se a loja pegou uma */
  pilotNumber?: number | null;
};

export type InviteState = { ok: boolean; message?: string; errors?: Record<string, string[]>; invite?: Invite } | null;
