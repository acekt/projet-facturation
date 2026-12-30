/** Ouvre la messagerie du poste. Dans l'application, seul le processus principal peut ouvrir une adresse externe. */
export async function openMailTo(email: string): Promise<void> {
  const url = `mailto:${email.trim()}`;
  if (window.electron?.openExternal) await window.electron.openExternal(url);
  else window.location.href = url;
}

/** Ouvre une page dans le navigateur. Le processus principal n'accepte que les sites de sa liste (`main/ipc.js`). */
export async function openWebPage(url: string): Promise<void> {
  if (window.electron?.openExternal) await window.electron.openExternal(url);
  else window.open(url, "_blank", "noopener,noreferrer");
}
