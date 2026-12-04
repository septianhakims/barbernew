'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'

const ITEMS = [
  { href: '/owner', label: 'Dashboard' },
  { href: '/owner/transaksi', label: 'Transaksi' },
  { href: '/owner/tunai', label: 'Tunai' },
  { href: '/owner/periode', label: 'Periode' },
  { href: '/owner/kelola', label: 'Kelola' },
  { href: '/owner/qr', label: 'QR Kasir' },
]

export function OwnerNav() {
  const path = usePathname()
  const active = (href: string) => (href === '/owner' ? path === '/owner' || path.startsWith('/owner/selisih') : path.startsWith(href))
  return (
    <nav aria-label="Menu pemilik" className="flex gap-1 overflow-x-auto md:flex-col">
      {ITEMS.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          className={cn(
            'shrink-0 rounded-lg px-3 py-2 text-sm whitespace-nowrap',
            active(i.href) ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
          )}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  )
}
