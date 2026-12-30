/** Le logo est enregistré en texte (base64, +33 %) et limité à 2 Mo encodés par le serveur : 1,5 Mo de fichier. */
const MAX_LOGO_BYTES = 1.5 * 1024 * 1024 - 1024;
const LOGO_TYPES = ["image/png", "image/jpeg", "image/svg+xml"];

export const LOGO_ACCEPT = LOGO_TYPES.join(",");
export const LOGO_HINT = "PNG, JPG ou SVG, 1,5 Mo au maximum";

/** Un fichier abîmé portait la bonne extension : il était accepté, puis les factures s'imprimaient avec un logo vide. */
async function isReadableImage(dataUrl: string): Promise<boolean> {
  const image = new Image();
  if (typeof image.decode !== "function") return true;
  image.src = dataUrl;
  return image.decode().then(() => true, () => false);
}

export type LogoFileResult = { ok: true; dataUrl: string } | { ok: false; error: string };

/**
 * Lit un fichier de logo, avec les mêmes limites à l'installation et dans les paramètres (ADR-0106). L'écran
 * acceptait 2 Mo ; entre 1,5 et 2 Mo, l'enregistrement était ensuite refusé sans dire pourquoi.
 */
export function readLogoFile(file: File): Promise<LogoFileResult> {
  if (!LOGO_TYPES.includes(file.type)) return Promise.resolve({ ok: false, error: `Format non accepté : ${LOGO_HINT}.` });
  if (file.size > MAX_LOGO_BYTES) return Promise.resolve({ ok: false, error: `Ce fichier est trop lourd : ${LOGO_HINT}.` });
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result);
      resolve((await isReadableImage(dataUrl)) ? { ok: true, dataUrl } : { ok: false, error: "Cette image est illisible. Choisissez un autre fichier." });
    };
    reader.onerror = () => resolve({ ok: false, error: "Ce fichier n'a pas pu être lu." });
    reader.readAsDataURL(file);
  });
}
