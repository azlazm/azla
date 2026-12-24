import { expect, test } from "@playwright/test";

test("switches language and theme and keeps both", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByRole("combobox").selectOption("id");
  await page.getByRole("button", { name: "Gelap" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Masuk" })).toBeVisible();
  await expect(page.locator("html")).toHaveClass(/dark/);
});

test("unfinished features say so", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /Start meeting/ }).click();
  await expect(page.getByText("This feature is not available yet.")).toBeVisible();
});
