export interface QrisGateway {
  createQrisCharge(o: { orderId: string; amountRp: number; expiryMinutes: number }): Promise<{ qrString: string }>
}

/** Gateway palsu untuk demo tanpa akun Midtrans dan untuk tes. */
export const fakeGateway: QrisGateway = {
  async createQrisCharge(o) {
    return { qrString: 'DEMO-QRIS-' + o.orderId }
  },
}

export function getGateway(): QrisGateway {
  return fakeGateway
}
