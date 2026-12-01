/**
 * Konstanta kode role internal untuk authorization, JWT, dan SESSION_CONTEXT.
 * Kode internal tetap SUPER_ADMIN, OWNER, RESIDENT sesuai schema & constraint DB.
 */
export const ROLE = {
  SYSTEM_OWNER: 'SUPER_ADMIN',
  KOST_ADMIN: 'OWNER',
  RESIDENT: 'RESIDENT'
} as const;

export type SystemRole = (typeof ROLE)[keyof typeof ROLE];
