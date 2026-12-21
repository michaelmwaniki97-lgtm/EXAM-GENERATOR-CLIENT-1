const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");

const root = path.join(__dirname, "images");
fs.mkdirSync(root, { recursive: true });
const input = { create: { width: 8, height: 8, channels: 4, background: { r: 32, g: 128, b: 200, alpha: 1 } } };
Promise.all([
  sharp(input).png().toFile(path.join(root, "safe.png")),
  sharp(input).avif().toFile(path.join(root, "safe.avif")),
]).then(() => {
  fs.writeFileSync(path.join(root, "safe.svg"), '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="blue"/></svg>');
  console.log("SAFE_IMAGES_READY");
}).catch((error) => { console.error(error); process.exitCode = 1; });
