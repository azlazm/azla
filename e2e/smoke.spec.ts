import { expect, test } from "@playwright/test";

test("switches language and theme and keeps both", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByRole("combobox").selectOption("id");
  await page.getByRole("button", { name: "Gelap" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Masuk" })).toBeVisible();
  await expect(page.locator("html")).toHaveClass(/dark/);
});

test("protected pages require sign-in", async ({ page }) => {
  await page.goto("/app");
  await expect(page).toHaveURL(/\/sign-in/);
});
