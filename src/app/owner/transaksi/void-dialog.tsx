'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { ActionForm } from '../action-form'
import { voidTxAction } from '../actions'

export function VoidDialog({ txId, label }: { txId: string; label: string }) {
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="destructive" size="sm" />}>Batalkan</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Batalkan transaksi?</DialogTitle>
          <DialogDescription>{label}. Bagian barber dan tunai akan dibalik di minggu berjalan.</DialogDescription>
        </DialogHeader>
        <ActionForm action={voidTxAction} submitLabel="Batalkan transaksi" onDone={() => setOpen(false)} className="flex-col items-stretch" buttonClassName="bg-destructive text-white">
          <input type="hidden" name="txId" value={txId} />
          <label htmlFor={`reason-${txId}`} className="text-sm font-medium">Alasan (wajib)</label>
          <textarea id={`reason-${txId}`} name="reason" required rows={3} className="w-full rounded-md border bg-background p-2 text-sm" />
        </ActionForm>
      </DialogContent>
    </Dialog>
  )
}
