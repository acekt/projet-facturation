const fs = require('fs');
const path = require('path');

const logoPath = path.join(__dirname, '..', 'apps', 'desktop', 'public', 'logo.png');
const targetPath = path.join(__dirname, '..', 'apps', 'desktop', 'lib', 'constants', 'company-logo.ts');

const buf = fs.readFileSync(logoPath);
const b64 = 'data:image/png;base64,' + buf.toString('base64');

const targetDir = path.dirname(targetPath);
if (!fs.existsSync(targetDir)) {
  fs.mkdirSync(targetDir, { recursive: true });
}

const content = `/**
 * Logo de l'entreprise par défaut encodé en Data URI Base64 haute définition.
 * Évite toute dépendance HTTP relative (/logo.png) lors de la génération PDF Chromium / Electron.
 */
export const DEFAULT_COMPANY_LOGO_DATA_URI = ${JSON.stringify(b64)};
`;

fs.writeFileSync(targetPath, content, 'utf8');
console.log('Generated company-logo.ts successfully, size:', fs.statSync(targetPath).size);

