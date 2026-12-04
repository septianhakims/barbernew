import { enterDemo } from './actions/demo'

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 p-6">
      <h1 className="text-2xl font-semibold">Barber terima tunai tapi tidak dicatat? Aplikasi ini mendeteksinya.</h1>
      <div className="grid gap-3">
        <form action={enterDemo.bind(null, 'OWNER', undefined)}>
          <button className="h-12 w-full rounded-xl bg-primary font-medium text-primary-foreground">Masuk sebagai Pemilik</button>
        </form>
        <form action={enterDemo.bind(null, 'BARBER', undefined)}>
          <button className="h-12 w-full rounded-xl border font-medium">Masuk sebagai Barber</button>
        </form>
        <form action={enterDemo.bind(null, 'CUSTOMER', undefined)}>
          <button className="h-12 w-full rounded-xl border font-medium">Masuk sebagai Pelanggan</button>
        </form>
      </div>
    </main>
  )
}
