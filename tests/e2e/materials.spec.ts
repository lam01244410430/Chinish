import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { expect, test, type Locator, type Page } from "@playwright/test";

const db = new PrismaClient();
const prefix = `e2e-materials-${randomUUID()}-`;
const password = randomUUID();
const owner = { id: `${prefix}owner`, email: `${prefix}owner@example.test`, name: "Materials Owner" };
const other = { id: `${prefix}other`, email: `${prefix}other@example.test`, name: "Other Reader" };

test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL!);
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error("Materials browser fixtures require a local test database");
  }
  const passwordHash = await bcrypt.hash(password, 10);
  await db.user.createMany({ data: [owner, other].map((account) => ({ ...account, passwordHash })) });
});

test.afterAll(async () => {
  await db.user.deleteMany({ where: { id: { in: [owner.id, other.id] } } });
  await db.$disconnect();
});

async function login(page: Page, email: string, baseURL: string) {
  await page.context().addCookies([{ name: "locale", value: "vi", url: baseURL }]);
  await page.goto("/login?next=%2Fmaterials");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/materials");
}

async function createPdf(lines: string[]) {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  for (const line of lines) {
    const page = document.addPage([612, 792]);
    page.drawText(line, { x: 72, y: 700, size: 24, font });
  }
  return Buffer.from(await document.save());
}

async function drawStroke(page: Page, layer: Locator, points: Array<[number, number]>) {
  const box = await layer.boundingBox();
  expect(box).not.toBeNull();
  if (!box) throw new Error("Annotation layer is not visible");
  const coordinates = points.map(([x, y]) => [box.x + x * box.width, box.y + y * box.height] as const);
  const [first, ...remaining] = coordinates;
  if (!first) throw new Error("At least one stroke point is required");
  await page.mouse.move(first[0], first[1]);
  await page.mouse.down();
  for (const point of remaining) await page.mouse.move(point[0], point[1], { steps: 3 });
  await page.mouse.up();
}

async function expectNoOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
}

async function expectPageFitsWidth(page: Page) {
  await expect.poll(() => page.locator(".pdfViewerContainer").evaluate((container) => {
    const pageElement = container.querySelector<HTMLElement>(".page");
    return pageElement !== null &&
      pageElement.getBoundingClientRect().width <= container.getBoundingClientRect().width + 1;
  })).toBe(true);
}

async function getPageScrollFraction(page: Page, pageNumber: number): Promise<number | null> {
  return page.locator(".pdfViewerContainer").evaluate((container, targetPage) => {
    const pageElement = container.querySelector<HTMLElement>(`.page[data-page-number="${targetPage}"]`);
    if (!pageElement || pageElement.offsetHeight <= 0) return null;
    return (container.scrollTop - pageElement.offsetTop) / pageElement.offsetHeight;
  }, pageNumber);
}

async function waitForViewerScrollToSettle(page: Page) {
  await page.locator(".pdfViewerContainer").evaluate((container) => new Promise<void>((resolve) => {
    let previousScrollTop = container.scrollTop;
    let stableFrames = 0;
    const check = () => {
      const currentScrollTop = container.scrollTop;
      stableFrames = Math.abs(currentScrollTop - previousScrollTop) < 0.5 ? stableFrames + 1 : 0;
      previousScrollTop = currentScrollTop;
      if (stableFrames >= 6) {
        resolve();
      } else {
        requestAnimationFrame(check);
      }
    };
    requestAnimationFrame(check);
  }));
}

async function expectPageScrollFraction(page: Page, pageNumber: number, expectedFraction: number) {
  await expect.poll(async () => {
    const fraction = await getPageScrollFraction(page, pageNumber);
    return fraction === null ? Number.POSITIVE_INFINITY : Math.abs(fraction - expectedFraction);
  }).toBeLessThanOrEqual(0.1);
}

async function expectTargetsAtLeast44(page: Page, selector: string) {
  const shortTargets = await page.locator(selector).evaluateAll((elements) => elements
    .filter((element) => element.getBoundingClientRect().height < 44)
    .map((element) => `${element.tagName.toLowerCase()}.${element.className}`));
  expect(shortTargets).toEqual([]);
}

async function waitForProgress(page: Page, value: string) {
  const response = page.waitForResponse((candidate) =>
    candidate.url().includes("/api/materials/") &&
    candidate.url().endsWith("/progress") &&
    candidate.request().method() === "PUT" &&
    (candidate.request().postDataJSON() as { page?: number }).page === Number(value),
  );
  const input = page.getByRole("textbox", { name: "Số trang" });
  await input.fill(value);
  await input.press("Enter");
  await expect(input).toHaveValue(value);
  await response;
}

test("stores PDFs locally, restores reading position, re-picks on a new device, and scopes ownership", async ({ page, browser, baseURL }, testInfo) => {
  await page.addInitScript(() => {
    const inkCalls: Array<{ color: string; diameter: number }> = [];
    const inkPresentationAreas: boolean[] = [];
    Object.defineProperty(window, "__inkCalls", { configurable: true, value: inkCalls });
    Object.defineProperty(window, "__inkPresentationAreas", { configurable: true, value: inkPresentationAreas });
    Object.defineProperty(navigator, "ink", {
      configurable: true,
      value: {
        requestPresenter: async (options?: { presentationArea?: Element | null }) => {
          inkPresentationAreas.push(options?.presentationArea?.matches("svg[data-annotation-layer]") ?? false);
          return {
            updateInkTrailStartPoint(_event: PointerEvent, style: { color: string; diameter: number }) {
              inkCalls.push(style);
            },
          };
        },
      },
    });
  });
  const pdf = await createPdf(["Page 1", "Page 2", "Page 3"]);
  const differentPdf = await createPdf(["Different page"]);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await login(page, owner.email, baseURL!);

  const metadataRequest = page.waitForRequest((request) =>
    request.url().endsWith("/api/materials") && request.method() === "POST",
  );
  const annotationsRequest = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname.endsWith("/annotations") &&
      url.searchParams.get("after") === "0" &&
      response.request().method() === "GET";
  });
  await page.locator('input[type="file"]').setInputFiles({
    name: "three-page.pdf",
    mimeType: "",
    buffer: pdf,
  });
  const request = await metadataRequest;
  expect(request.headers()["content-type"]).toContain("application/json");
  expect(request.postDataJSON()).toMatchObject({
    sha256: /^[0-9a-f]{64}$/,
    fileName: "three-page.pdf",
    sizeBytes: pdf.length,
    pageCount: 3,
  });
  expect(Object.keys(request.postDataJSON())).toEqual(["sha256", "fileName", "sizeBytes", "pageCount"]);
  await expect(page).toHaveURL(/\/materials\/[^/]+$/);
  const annotationsResponse = await annotationsRequest;
  expect(annotationsResponse.status()).toBe(200);
  expect(await annotationsResponse.json()).toEqual({ pages: [], nextPage: null });
  const materialId = new URL(page.url()).pathname.split("/").at(-1)!;
  const pageInput = page.getByRole("textbox", { name: "Số trang" });
  await expect(pageInput).toBeVisible();
  await expect(pageInput).toHaveAttribute("type", "text");
  await expect(pageInput).toHaveAttribute("inputmode", "numeric");
  await expect(pageInput).toHaveAttribute("pattern", "[0-9]*");
  await expect(page.getByText("/ 3", { exact: true })).toBeVisible();
  const progressPages: number[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/progress")) {
      progressPages.push((request.postDataJSON() as { page?: number }).page ?? 0);
    }
  });

  const penToggle = page.getByRole("button", { name: "Bút", exact: true }).first();
  await expect(penToggle).toBeEnabled();
  const annotationLayer = page.locator('.pdfViewer svg[data-annotation-layer][data-page-number="1"]');
  await expect(annotationLayer).toBeAttached();
  await penToggle.click();
  const penSave = page.waitForResponse((response) =>
    response.url().endsWith("/annotations/1") && response.request().method() === "PATCH",
  );
  await drawStroke(page, annotationLayer, [[0.12, 0.24], [0.22, 0.28], [0.34, 0.32]]);
  expect((await penSave).status()).toBe(200);
  await expect(annotationLayer.locator("path")).toHaveCount(1);
  const penInkCalls = await page.evaluate(() => (window as Window & {
    __inkCalls?: Array<{ color: string; diameter: number }>;
  }).__inkCalls ?? []);
  expect(penInkCalls.length).toBeGreaterThan(0);
  expect(penInkCalls[0]).toMatchObject({ color: "#111827" });
  expect(penInkCalls.every(({ diameter }) => diameter > 0)).toBe(true);
  expect(await page.evaluate(() => (window as Window & {
    __inkPresentationAreas?: boolean[];
  }).__inkPresentationAreas ?? [])).toContain(true);

  const undoSave = page.waitForResponse((response) =>
    response.url().endsWith("/annotations/1") && response.request().method() === "PATCH",
  );
  await page.getByRole("button", { name: "Hoàn tác", exact: true }).click();
  await expect(annotationLayer.locator("path")).toHaveCount(0);
  expect((await undoSave).status()).toBe(200);
  const redoSave = page.waitForResponse((response) =>
    response.url().endsWith("/annotations/1") && response.request().method() === "PATCH",
  );
  await page.getByRole("button", { name: "Làm lại", exact: true }).click();
  await expect(annotationLayer.locator("path")).toHaveCount(1);
  expect((await redoSave).status()).toBe(200);
  await page.reload();
  await expect(penToggle).toBeEnabled();
  await expect(annotationLayer.locator("path")).toHaveCount(1);
  const inkCallCountBeforeHighlighter = await page.evaluate(() => (window as Window & {
    __inkCalls?: Array<{ color: string; diameter: number }>;
  }).__inkCalls?.length ?? 0);
  await penToggle.click();
  await page.getByRole("button", { name: "Bút dạ quang" }).click();
  const highlighterSave = page.waitForResponse((response) =>
    response.url().endsWith("/annotations/1") && response.request().method() === "PATCH",
  );
  await drawStroke(page, annotationLayer, [[0.15, 0.55], [0.25, 0.57], [0.37, 0.59]]);
  expect((await highlighterSave).status()).toBe(200);
  await expect(annotationLayer.locator("path")).toHaveCount(2);
  await expect(annotationLayer.locator('path[opacity="0.35"]')).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => (window as Window & {
    __inkCalls?: Array<{ color: string; diameter: number }>;
  }).__inkCalls?.length ?? 0)).toBe(inkCallCountBeforeHighlighter);

  await page.getByRole("button", { name: "Tẩy nét" }).click();
  const eraseSave = page.waitForResponse((response) =>
    response.url().endsWith("/annotations/1") && response.request().method() === "PATCH",
  );
  await drawStroke(page, annotationLayer, [[0.12, 0.24], [0.22, 0.28], [0.34, 0.32]]);
  expect((await eraseSave).status()).toBe(200);
  await expect(annotationLayer.locator("path")).toHaveCount(1);
  await expect(annotationLayer.locator('path[opacity="0.35"]')).toHaveCount(1);
  await page.reload();
  await expect(penToggle).toBeEnabled();
  await expect(annotationLayer.locator("path")).toHaveCount(1);
  await penToggle.click();
  await expect.poll(() => annotationLayer.evaluate((layer) => getComputedStyle(layer).pointerEvents)).toBe("auto");
  await page.screenshot({
    path: testInfo.outputPath("reader-annotations-1920x1080.png"),
    animations: "disabled",
  });
  await penToggle.click();
  await page.setViewportSize({ width: 390, height: 844 });
  await penToggle.click();
  await expect(penToggle).toHaveAttribute("aria-pressed", "true");
  await expectNoOverflow(page);
  await expectTargetsAtLeast44(page, '[data-material-reader] [data-annotation-control]:visible');
  const annotationToolbar = page.locator("[data-material-reader] > div").first();
  await expect.poll(() => annotationToolbar.evaluate((toolbar) => toolbar.scrollWidth > toolbar.clientWidth)).toBe(true);
  await annotationToolbar.evaluate((toolbar) => {
    const toggle = toolbar.querySelector<HTMLElement>("[data-annotation-control]");
    if (!toggle) return;
    const toggleLeft = toggle.getBoundingClientRect().left - toolbar.getBoundingClientRect().left + toolbar.scrollLeft;
    toolbar.scrollLeft = Math.max(0, toggleLeft - 40);
  });
  await page.screenshot({
    path: testInfo.outputPath("reader-annotations-390x844.png"),
    animations: "disabled",
  });
  await penToggle.click();
  await expect.poll(() => annotationLayer.evaluate((layer) => getComputedStyle(layer).pointerEvents)).toBe("none");
  await page.setViewportSize({ width: 1920, height: 1080 });
  await waitForViewerScrollToSettle(page);

  await waitForProgress(page, "3");
  await expectNoOverflow(page);
  await page.screenshot({ path: testInfo.outputPath("reader-1920x1080.png"), animations: "disabled" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(pageInput).toHaveValue("3");
  await expectPageFitsWidth(page);
  await expectNoOverflow(page);
  await expectTargetsAtLeast44(page, '[data-material-reader] button:visible, [data-material-reader] a:visible, [data-material-reader] input:visible:not([type="file"])');
  await page.screenshot({ path: testInfo.outputPath("reader-390x844.png"), animations: "disabled" });

  await page.setViewportSize({ width: 390, height: 300 });
  await expect(pageInput).toHaveValue("3");
  await waitForViewerScrollToSettle(page);
  const initialFraction = await page.locator(".pdfViewerContainer").evaluate((container) => {
    const pageElement = container.querySelector<HTMLElement>('.page[data-page-number="3"]');
    if (!pageElement || pageElement.offsetHeight <= 0) throw new Error("Page 3 is not available for scroll-position testing");
    container.scrollTop = pageElement.offsetTop + 0.5 * pageElement.offsetHeight;
    return (container.scrollTop - pageElement.offsetTop) / pageElement.offsetHeight;
  });
  expect(Math.abs(initialFraction - 0.5)).toBeLessThanOrEqual(0.1);

  await page.setViewportSize({ width: 1920, height: 300 });
  await expect(pageInput).toHaveValue("3");
  await waitForViewerScrollToSettle(page);
  await expectPageScrollFraction(page, 3, initialFraction);
  await page.setViewportSize({ width: 390, height: 300 });
  await expect(pageInput).toHaveValue("3");
  await waitForViewerScrollToSettle(page);
  await expectPageScrollFraction(page, 3, initialFraction);

  await page.reload();
  const pageInputAfterReload = page.getByRole("textbox", { name: "Số trang" });
  await expect(pageInputAfterReload).toHaveValue("3");
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect(pageInputAfterReload).toHaveValue("3");
  const pageOneRequest = page.waitForRequest((request) =>
    request.url().endsWith("/progress") &&
    request.method() === "PUT" &&
    (request.postDataJSON() as { page?: number }).page === 1,
  { timeout: 1200 }).then(
    () => true,
    (error: Error) => {
      if (error.name === "TimeoutError") return false;
      throw error;
    },
  );
  await expect(pageOneRequest).resolves.toBe(false);
  expect(progressPages).not.toContain(1);

  const search = page.getByRole("searchbox", { name: "Tìm trong tài liệu" });
  await waitForProgress(page, "1");
  await search.fill("Page");
  await search.press("Enter");
  await expect(page.locator(".pdfViewer .highlight.selected").first()).toBeVisible();
  await expect(pageInputAfterReload).toHaveValue("1");
  const searchProgress = page.waitForResponse((candidate) =>
    candidate.url().endsWith("/progress") &&
    candidate.request().method() === "PUT" &&
    (candidate.request().postDataJSON() as { page?: number }).page === 2,
  );
  await search.press("Enter");
  await expect(pageInputAfterReload).toHaveValue("2");
  await searchProgress;
  const libraryState = await page.evaluate(async () => (await fetch("/api/materials", { cache: "no-store" })).json());
  expect(libraryState.items.find((item: { id: string }) => item.id === materialId)?.lastPage).toBe(2);
  await page.getByRole("link", { name: "Tài liệu" }).click();
  await expect(page).toHaveURL(/\/materials$/);
  const item = page.locator("article").filter({ hasText: "three-page" });
  await expect(item).toBeVisible();
  await expect(item).toContainText("Trang 2/3");
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expectNoOverflow(page);
  await page.screenshot({ path: testInfo.outputPath("shelf-1920x1080.png"), animations: "disabled" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoOverflow(page);
  await expectTargetsAtLeast44(page, "main button:visible, main input:visible:not([type=file]), main a:visible");
  await page.screenshot({ path: testInfo.outputPath("shelf-390x844.png"), animations: "disabled" });

  const newDevice = await browser.newContext({
    baseURL,
    locale: "vi-VN",
    viewport: { width: 390, height: 844 },
  });
  const newDevicePage = await newDevice.newPage();
  try {
    await login(newDevicePage, owner.email, baseURL!);
    const row = newDevicePage.locator("article").filter({ hasText: "three-page" });
    await expect(row.getByRole("button", { name: "Chọn lại tệp" })).toBeVisible();
    await expectNoOverflow(newDevicePage);
    await expectTargetsAtLeast44(newDevicePage, "main button:visible, main input:visible:not([type=file]), main a:visible");
    await newDevicePage.screenshot({ path: testInfo.outputPath("repick-390x844.png"), animations: "disabled" });

    await row.getByRole("button", { name: "Chọn lại tệp" }).click();
    await newDevicePage.locator('input[type="file"]').setInputFiles({
      name: "different.pdf",
      mimeType: "",
      buffer: differentPdf,
    });
    await expect(row.getByRole("alert")).toHaveText("Tệp không khớp với bản đã lưu");
    await row.getByRole("button", { name: "Chọn lại tệp" }).click();
    await newDevicePage.locator('input[type="file"]').setInputFiles({
      name: "three-page.pdf",
      mimeType: "",
      buffer: pdf,
    });
    await expect(newDevicePage).toHaveURL(new RegExp(`/materials/${materialId}$`));
    await expect(newDevicePage.locator(".pdfViewer .page")).toHaveCount(3);
    await expectPageFitsWidth(newDevicePage);
    const newDevicePageInput = newDevicePage.getByRole("textbox", { name: "Số trang" });
    await expect(newDevicePageInput).toHaveValue("2");
    await newDevicePageInput.fill("1");
    await newDevicePageInput.press("Enter");
    await expect(newDevicePageInput).toHaveValue("1");
    await expect(newDevicePage.locator('.pdfViewer svg[data-annotation-layer][data-page-number="1"] path')).toHaveCount(1);
  } finally {
    await newDevice.close();
  }

  const otherContext = await browser.newContext({ baseURL });
  try {
    const otherPage = await otherContext.newPage();
    await login(otherPage, other.email, baseURL!);
    const response = await otherPage.goto(`/materials/${materialId}`);
    expect(response?.status()).toBe(404);
  } finally {
    await otherContext.close();
  }

  await page.goto("/materials");
  const deleteRow = page.locator("article").filter({ hasText: "three-page" });
  await deleteRow.getByRole("button", { name: "Xóa", exact: true }).click();
  await deleteRow.getByRole("button", { name: "Xác nhận xóa", exact: true }).click();
  await expect(deleteRow).toHaveCount(0);
});

test("reports encrypted PDFs without uploading their contents", async ({ page, baseURL }) => {
  await login(page, owner.email, baseURL!);
  const encrypted = await readFile("tests/fixtures/encrypted.pdf");
  await page.locator('input[type="file"]').setInputFiles({
    name: "encrypted.pdf",
    mimeType: "application/pdf",
    buffer: encrypted,
  });
  await expect(page.getByText("PDF được bảo vệ bằng mật khẩu.", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/materials$/);
});

test("removes a new local PDF when metadata registration is rejected", async ({ page, baseURL }) => {
  const pdf = await createPdf(["Rejected import"]);
  const sha256 = createHash("sha256").update(pdf).digest("hex");
  await login(page, owner.email, baseURL!);
  await page.route("**/api/materials", async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 409,
      contentType: "application/json",
      body: JSON.stringify({ error: { code: "too_many" } }),
    });
  });

  await page.locator('input[type="file"]').setInputFiles({
    name: "rejected.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  await expect(page.getByText("Bạn đã lưu tối đa 500 tài liệu.", { exact: true })).toBeVisible();
  const hasLocalCopy = await page.evaluate((fileKey) => new Promise<boolean>((resolve, reject) => {
    const request = indexedDB.open("chinish-materials", 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const fileRequest = database.transaction("files", "readonly").objectStore("files").get(fileKey);
      fileRequest.onsuccess = () => {
        database.close();
        resolve(fileRequest.result !== undefined);
      };
      fileRequest.onerror = () => {
        database.close();
        reject(fileRequest.error);
      };
    };
  }), `${owner.id}:${sha256}`);
  expect(hasLocalCopy).toBe(false);
});
