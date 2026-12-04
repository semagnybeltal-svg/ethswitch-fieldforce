import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const sourceLogo = path.resolve('public/ethswitch-logo.png');
const assetsDir = path.resolve('assets');

if (!fs.existsSync(sourceLogo)) {
  throw new Error(`Missing source logo at ${sourceLogo}`);
}

fs.mkdirSync(assetsDir, { recursive: true });

const WHITE = { r: 255, g: 255, b: 255, alpha: 1 };

async function createCenteredPng(filename, canvasSize, logoMaxSize) {
  const resized = await sharp(sourceLogo)
    .resize(logoMaxSize, logoMaxSize, {
      fit: 'inside',
      withoutEnlargement: false,
    })
    .png()
    .toBuffer();

  await sharp({
    create: {
      width: canvasSize,
      height: canvasSize,
      channels: 4,
      background: WHITE,
    },
  })
    .composite([{ input: resized, gravity: 'center' }])
    .png()
    .toFile(path.join(assetsDir, filename));
}

// Launcher icons (1024x1024) — scaled inside the Android adaptive safe zone so the logo is never clipped
await createCenteredPng('icon-only.png', 1024, 640);
await createCenteredPng('icon-foreground.png', 1024, 580);

// Solid white adaptive icon background (matches your logo seamlessly)
await sharp({
  create: {
    width: 1024,
    height: 1024,
    channels: 4,
    background: WHITE,
  },
})
  .png()
  .toFile(path.join(assetsDir, 'icon-background.png'));

// Splash screens (2732x2732) for portrait, landscape, light, and dark modes
await createCenteredPng('splash.png', 2732, 1100);
await createCenteredPng('splash-dark.png', 2732, 1100);

console.log('EthSwitch Android icon and splash source PNGs generated in /assets');