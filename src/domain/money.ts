export type Line = { serviceId: string; name: string; priceRp: number }

/** Bagi hasil dari harga kotor. Bagian barber dibulatkan ke bawah, sisanya pemilik (menanggung diskon). */
export function computeShares(i: { lines: Line[]; discountRp: number; barberPct: number }) {
  const grossRp = i.lines.reduce((s, l) => s + l.priceRp, 0)
  const totalRp = grossRp - i.discountRp
  const barberShareRp = Math.floor((grossRp * i.barberPct) / 100)
  const ownerShareRp = totalRp - barberShareRp
  return { grossRp, totalRp, barberShareRp, ownerShareRp }
}

/** MDR QRIS dalam persen (mis. 0.7), dibulatkan ke rupiah terdekat. */
export function qrisFee(totalRp: number, mdrPercent: number): number {
  return Math.round((totalRp * mdrPercent) / 100)
}

const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })

export function formatRupiah(rp: number): string {
  return rupiah.format(rp)
}
