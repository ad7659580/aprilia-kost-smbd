export const ROLE_LABEL = {
    SUPER_ADMIN: 'OWNER',
    OWNER: 'ADMIN',
    RESIDENT: 'PENGHUNI',
    super_admin: 'OWNER',
    owner: 'ADMIN',
    resident: 'PENGHUNI',
} as const

export type RoleCode = 'SUPER_ADMIN' | 'OWNER' | 'RESIDENT'
export type LowerRoleCode = 'super_admin' | 'owner' | 'resident'

export function getRoleLabel(role: string | null | undefined): string {
    if (!role) return '-'
    if (role in ROLE_LABEL) {
        return ROLE_LABEL[role as keyof typeof ROLE_LABEL]
    }
    if (role === 'SYSTEM') return 'Sistem'
    if (role === 'ANONYMOUS') return 'Anonim'
    return role
}
