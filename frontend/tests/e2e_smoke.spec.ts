import { expect, test } from "@playwright/test";

test("projects normalized box coordinates and follows a responsive image", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await page.route("http://localhost:8000/analyze", (route) =>
    route.fulfill({
      status: 200,
      headers: {
        "access-control-allow-origin": "http://localhost:3000",
        "content-type": "text/event-stream",
      },
      body: [
        "event: text\ndata: Found the region.\n\n",
        'event: box\ndata: {"label":"Fixture region","box_2d":[100,200,500,600],"severity":"LOW"}\n\n',
      ].join(""),
    }),
  );

  await page.goto("http://localhost:3000");
  await page.addStyleTag({ content: 'section[aria-label="Image grounding"] { max-width: 500px; }' });

  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1000;
    canvas.height = 1000;
    return canvas.toDataURL("image/png");
  });
  await page.locator('input[type="file"]').setInputFiles({
    name: "square.png",
    mimeType: "image/png",
    buffer: Buffer.from(dataUrl.split(",")[1], "base64"),
  });

  await page.getByRole("button", { name: "Analyze", exact: true }).click();
  await expect(page.getByText("Found the region.")).toBeVisible();
  const image = page.getByAltText("Uploaded preview");
  const box = page.getByRole("region", { name: "Image grounding" }).locator("svg rect");
  await expect(box).toBeVisible();

  async function projection() {
    const frame = await image.boundingBox();
    const rect = await box.evaluate((element) => {
      const svgRect = element as SVGRectElement;
      const bounds = svgRect.getBBox();
      const transform = svgRect.getScreenCTM();
      if (!transform) throw new Error("Overlay transform is missing.");
      const start = new DOMPoint(bounds.x, bounds.y).matrixTransform(transform);
      const end = new DOMPoint(
        bounds.x + bounds.width, bounds.y + bounds.height,
      ).matrixTransform(transform);
      return { x: start.x, y: start.y, width: end.x - start.x, height: end.y - start.y };
    });
    if (!frame || !rect) throw new Error("Image or overlay is missing.");
    return {
      width: frame.width,
      height: frame.height,
      edges: [
        rect.y - frame.y,
        rect.x - frame.x,
        rect.y + rect.height - frame.y,
        rect.x + rect.width - frame.x,
      ],
    };
  }

  expect(await projection()).toEqual({ width: 500, height: 500, edges: [50, 100, 250, 300] });
  await page.setViewportSize({ width: 400, height: 900 });
  const smaller = await projection();
  expect(smaller.width).toBeLessThan(500);
  const expectedEdges = [0.1 * smaller.height, 0.2 * smaller.width,
    0.5 * smaller.height, 0.6 * smaller.width];
  expectedEdges.forEach((edge, index) => expect(smaller.edges[index]).toBeCloseTo(edge, 1));

  await page.getByRole("button", { name: "Fixture region" }).hover();
  await expect(page.getByText("[ymin, xmin, ymax, xmax] = [100, 200, 500, 600]")).toBeVisible();
  await page.getByRole("checkbox", { name: "Show bounding boxes" }).uncheck();
  await expect(box).toHaveCount(0);
  await expect(image).toBeVisible();
});
