import { test, expect } from '@playwright/test'

test('顯示開始選單', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('h1')).toHaveText('深海獵食')
})
