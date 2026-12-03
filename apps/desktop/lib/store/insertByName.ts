/**
 * M08-024 : insère un élément à sa place dans une liste triée par nom, dans l'ordre que renvoie le serveur
 * (`ORDER BY name ASC` de SQLite, comparaison binaire). Ajouté en fin de liste, un nouveau client ou service
 * tombait sur la dernière page de la liste et paraissait absent jusqu'au rechargement suivant.
 */
export function insertByName<T extends { id: string; name?: string | null }>(list: T[], item: T): T[] {
  const withoutItem = list.filter((existing) => existing.id !== item.id);
  const key = item.name ?? "";
  const index = withoutItem.findIndex((existing) => (existing.name ?? "") > key);
  if (index === -1) return [...withoutItem, item];
  return [...withoutItem.slice(0, index), item, ...withoutItem.slice(index)];
}
