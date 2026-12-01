
import type { ReactNode } from 'react'

interface AuthLayoutProps {
    children: ReactNode
}

function AuthLayout({ children }: AuthLayoutProps) {
    return (
        <main className="auth-layout">
            {children}
        </main>
    )
}

export default AuthLayout
