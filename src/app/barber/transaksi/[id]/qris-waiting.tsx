'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { simulatePaymentAction } from '../../actions'

export function QrisWaiting(props: { txId: string; expiresAt: string; qrDataUrl: string; canSimulate: boolean }) {
  const router = useRouter()
  const [left, setLeft] = useState(() => Math.max(0, Date.parse(props.expiresAt) - Date.now()))
  const [simulating, startSimulate] = useTransition()

  useEffect(() => {
    const tick = setInterval(() => setLeft(Math.max(0, Date.parse(props.expiresAt) - Date.now())), 1000)
    const poll = setInterval(async () => {
      const res = await fetch(`/barber/status/${props.txId}`, { cache: 'no-store' })
      if (!res.ok) return
      const { status } = (await res.json()) as { status: string }
      if (status !== 'PENDING') router.refresh()
    }, 3000)
    return () => {
      clearInterval(tick)
      clearInterval(poll)
    }
  }, [props.expiresAt, props.txId, router])

  const mm = String(Math.floor(left / 60000)).padStart(2, '0')
  const ss = String(Math.floor((left % 60000) / 1000)).padStart(2, '0')

  return (
    <div className="space-y-3 rounded-xl border p-4 text-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={props.qrDataUrl} alt="QRIS untuk dibayar pelanggan" width={280} height={280} className="mx-auto" />
      <p className="text-sm text-muted-foreground">
        Minta pelanggan scan QR ini. Berlaku <span className="font-mono font-semibold text-foreground">{mm}:{ss}</span>
      </p>
      {props.canSimulate && (
        <Button
          variant="outline"
          className="w-full"
          disabled={simulating}
          onClick={() =>
            startSimulate(async () => {
              await simulatePaymentAction(props.txId)
              router.refresh()
            })
          }
        >
          {simulating ? 'Memproses…' : 'Simulasikan pembayaran'}
        </Button>
      )}
    </div>
  )
}
