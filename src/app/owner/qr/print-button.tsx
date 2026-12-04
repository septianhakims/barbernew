'use client'

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="h-9 rounded-md border px-3 text-sm hover:bg-muted print:hidden">
      Cetak
    </button>
  )
}
