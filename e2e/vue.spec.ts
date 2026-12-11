import { test, expect } from '@playwright/test'

test('顯示開始選單', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Fish Eat Fish')
  await expect(page.getByRole('button', { name: '開始潛水' })).toBeVisible()
})
