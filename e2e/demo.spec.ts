import { expect, test } from '@playwright/test'

test('pemilik melihat "Perlu dicek", barber mencatat tunai dan hitungan hari ini bertambah', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /Masuk sebagai Pemilik/ }).click()
  await expect(page).toHaveURL(/\/owner$/)
  await expect(page.getByText('Perlu dicek').first()).toBeVisible()

  await page.getByRole('link', { name: 'Ganti peran' }).click()
  await page.getByRole('button', { name: /Masuk sebagai Barber/ }).click()
  await expect(page).toHaveURL(/\/barber$/)
  const count = async () => Number((await page.getByTestId('today-count').innerText()).replace(/\D/g, ''))
  const before = await count()

  await page.getByRole('link', { name: 'Transaksi baru' }).click()
  await page.getByRole('button', { name: /^Potong rambut/ }).click()
  await page.locator('label', { hasText: 'Tunai' }).click()
  await page.getByRole('button', { name: 'Simpan transaksi' }).click()
  await expect(page.getByText('Transaksi tercatat ✓')).toBeVisible()

  await page.getByRole('link', { name: 'Kembali' }).click()
  await expect(page.getByTestId('today-count')).toBeVisible()
  expect(await count()).toBe(before + 1)
})
