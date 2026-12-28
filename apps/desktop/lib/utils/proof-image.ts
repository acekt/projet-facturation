const PROOF_TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_SIDE = 1200;

export const PROOF_ACCEPT = PROOF_TYPES.join(",");
export const PROOF_HINT = "PNG, JPG ou WebP, 10 Mo au maximum";

export type ProofFileResult = { ok: true; dataUrl: string } | { ok: false; error: string };

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image illisible"));
    img.src = url;
  });
}

/**
 * Lit la photo d'un justificatif et la réduit (1200 px au plus) avant l'enregistrement (ADR-0106). Un fichier abîmé
 * était enregistré tel quel et n'affichait rien ensuite ; il est maintenant refusé tout de suite.
 */
export async function readProofImage(file: File): Promise<ProofFileResult> {
  if (!PROOF_TYPES.includes(file.type)) return { ok: false, error: `Format non accepté : ${PROOF_HINT}.` };
  if (file.size > MAX_FILE_BYTES) return { ok: false, error: `Ce fichier est trop lourd : ${PROOF_HINT}.` };
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const ratio = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * ratio));
    canvas.height = Math.max(1, Math.round(img.height * ratio));
    const ctx = canvas.getContext("2d");
    if (!ctx) return { ok: false, error: "Cette image n'a pas pu être préparée." };
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const webp = canvas.toDataURL("image/webp", 0.75);
    return { ok: true, dataUrl: webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/jpeg", 0.75) };
  } catch {
    return { ok: false, error: "Cette image n'a pas pu être lue : le fichier est peut-être abîmé." };
  } finally {
    URL.revokeObjectURL(url);
  }
}
