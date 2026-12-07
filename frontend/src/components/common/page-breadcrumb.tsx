import { Fragment } from 'react'
import { Link } from 'react-router-dom'

// Separator '\u203A' (U+203A) ditulis sebagai escape agar aman dari salah baca encoding.
const BREADCRUMB_SEPARATOR = '\u203A'

export interface BreadcrumbItem {
    label: string
    to?: string
}

interface PageBreadcrumbProps {
    items: Array<BreadcrumbItem | string>
}

// Breadcrumb standar seluruh halaman (acuan: Dashboard).
// Item terakhir adalah halaman aktif dan ditampilkan tebal.
function PageBreadcrumb({ items }: PageBreadcrumbProps) {
    const normalized = items.map(item =>
        typeof item === 'string' ? { label: item } : item,
    )

    return (
        <nav className="page-breadcrumb" aria-label="Breadcrumb">
            {normalized.map((item, index) => {
                const isLast = index === normalized.length - 1

                return (
                    <Fragment key={`${item.label}-${index}`}>
                        {index > 0 && (
                            <span className="page-breadcrumb-separator" aria-hidden="true">{BREADCRUMB_SEPARATOR}</span>
                        )}
                        {isLast ? (
                            <strong aria-current="page">{item.label}</strong>
                        ) : item.to ? (
                            <Link to={item.to}>{item.label}</Link>
                        ) : (
                            <span className="page-breadcrumb-item">{item.label}</span>
                        )}
                    </Fragment>
                )
            })}
        </nav>
    )
}

export default PageBreadcrumb
