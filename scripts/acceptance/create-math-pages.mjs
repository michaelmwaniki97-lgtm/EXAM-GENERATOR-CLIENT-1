import { createCanvas } from "@napi-rs/canvas";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const directory = resolve("output/acceptance");
await mkdir(directory, { recursive: true });
const pages = [
  ["Grade 8 Mathematics • Synthetic test page 1", "Page 1", "A rectangular garden is 8 m long and 5 m wide.", "Its perimeter is 2 × (8 + 5) = 26 m.", "Three quiz scores are 6, 8 and 10.", "Their mean is (6 + 8 + 10) ÷ 3 = 8."],
  ["Grade 8 Mathematics • Synthetic test page 2", "Page 2", "The equation 3x + 5 = 20 has x = 5.", "A ribbon 2.5 metres long measures 250 centimetres.", "A triangle with base 12 m and height 7 m", "has area ½ × 12 × 7 = 42 square metres."],
];
for (const [index, lines] of pages.entries()) {
  const canvas = createCanvas(1200, 1600);
  const context = canvas.getContext("2d");
  context.fillStyle = "#fffdf7";
  context.fillRect(0, 0, 1200, 1600);
  context.fillStyle = "#11203a";
  context.font = "bold 44px Arial";
  context.fillText(lines[0], 70, 115);
  context.font = "34px Arial";
  for (let line = 1; line < lines.length; line++) context.fillText(lines[line], 70, 220 + line * 90);
  if (index === 0) {
    context.lineWidth = 7;
    context.strokeStyle = "#202020";
    context.strokeRect(240, 960, 620, 360);
    context.font = "36px Arial";
    context.fillText("8 m", 500, 940);
    context.fillText("5 m", 875, 1140);
  }
  await writeFile(resolve(directory, `math-page-${index + 1}.png`), canvas.toBuffer("image/png"));
}
