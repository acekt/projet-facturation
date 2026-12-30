const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

/**
 * Icônes de l'application, dessinées à partir de deux fichiers SVG (ADR-0109) : `build/icon.svg`, et
 * `build/icon-petite.svg` sous 48 pixels, où le détail du premier n'est plus lisible (barre des tâches, titre de fenêtre).
 * Le Hub reçoit les mêmes dessins, aux noms que Next.js reconnaît (`src/app/{favicon.ico,icon.png,apple-icon.png}`).
 *
 * `public/logo.png` n'est pas une icône : c'est l'image d'exemple des documents sans logo d'entreprise. Elle n'est pas
 * touchée ici.
 */
const buildDir = path.resolve(__dirname, '..', 'build');
const publicDir = path.resolve(__dirname, '..', 'public');
const hubDir = path.resolve(__dirname, '..', '..', 'web-hub', 'src', 'app');

/** 20 et 40 : affichage Windows à 125 %. */
const ICO_SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256];
/** Onglet du navigateur : rien n'est lu au-delà de 48 pixels. */
const FAVICON_SIZES = [16, 32, 48];

function render(size) {
  const { file, width } = size < 48 ? { file: 'icon-petite.svg', width: 32 } : { file: 'icon.svg', width: 512 };
  // Dessin agrandi puis réduit : bords plus nets que le rendu direct à la taille finale.
  return sharp(path.join(buildDir, file), { density: Math.ceil((72 * size * 4) / width) }).resize(size, size).png().toBuffer();
}

async function renderIco(sizes) {
  const images = [];
  for (const size of sizes) images.push({ size, buf: await render(size) });

  // Entête ICO (6 octets)
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // Reserved
  header.writeUInt16LE(1, 2); // Type 1 = ICO
  header.writeUInt16LE(images.length, 4); // Nombre d'images

  const entries = [];
  let offset = 6 + images.length * 16;

  for (const { size, buf } of images) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size === 256 ? 0 : size, 0); // Largeur (0 = 256)
    entry.writeUInt8(size === 256 ? 0 : size, 1); // Hauteur (0 = 256)
    entry.writeUInt8(0, 2); // Palette
    entry.writeUInt8(0, 3); // Reserved
    entry.writeUInt16LE(1, 4); // Color planes
    entry.writeUInt16LE(32, 6); // Bits per pixel (32-bit RGBA)
    entry.writeUInt32LE(buf.length, 8); // Taille des données
    entry.writeUInt32LE(offset, 12); // Offset absolu
    entries.push(entry);
    offset += buf.length;
  }

  return Buffer.concat([header, ...entries, ...images.map((image) => image.buf)]);
}

async function generateIcons() {
  const files = [
    [path.join(buildDir, 'icon.png'), await render(512)],
    [path.join(publicDir, 'icon.png'), await render(256)],
    [path.join(buildDir, 'icon.ico'), await renderIco(ICO_SIZES)],
    [path.join(hubDir, 'icon.png'), await render(256)],
    [path.join(hubDir, 'apple-icon.png'), await render(180)],
    [path.join(hubDir, 'favicon.ico'), await renderIco(FAVICON_SIZES)],
  ];
  for (const [file, content] of files) {
    fs.writeFileSync(file, content);
    console.log(`[generate-icons] ${path.relative(path.resolve(__dirname, '..', '..'), file)} : ${content.length} octets`);
  }
}

generateIcons().catch((err) => {
  console.error('[generate-icons] Erreur :', err);
  process.exitCode = 1;
});
