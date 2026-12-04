import Link from 'next/link'
import { OwnerNav } from './nav'

export default function OwnerLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col md:flex-row">
      <aside className="border-b bg-background p-3 md:w-52 md:shrink-0 md:border-r md:border-b-0 md:p-4 print:hidden">
        <div className="mb-3 flex items-center justify-between md:block">
          <div>
            <p className="text-xs text-muted-foreground">Pemilik</p>
            <p className="font-semibold">Barbershop Demo</p>
          </div>
          <Link href="/" className="text-xs text-primary underline-offset-4 hover:underline md:mt-1 md:inline-block">Ganti peran</Link>
        </div>
        <OwnerNav />
      </aside>
      <main className="min-w-0 flex-1 p-4 md:p-6">{children}</main>
    </div>
  )
}
