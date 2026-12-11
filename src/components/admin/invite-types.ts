export type Invite = {
  url: string;
  expiresAt: string;
  name: string;
  phone: string;
  storeName: string;
  storeId: string;
  platform: string;
  reset?: boolean;
};

export type InviteState = { ok: boolean; message?: string; errors?: Record<string, string[]>; invite?: Invite } | null;
