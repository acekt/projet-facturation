import { screen, waitFor, within } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'

/** jsdom ne connaît ni la capture du pointeur ni ResizeObserver, dont se servent les menus, les bulles et les listes. */
export function installPointerSupport() {
  HTMLElement.prototype.hasPointerCapture ??= () => false
  HTMLElement.prototype.setPointerCapture ??= () => {}
  HTMLElement.prototype.releasePointerCapture ??= () => {}
  HTMLElement.prototype.scrollIntoView ??= () => {}
  globalThis.ResizeObserver ??= class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}

/** Carte de filtre d'une liste : « En retard », son nombre, et si elle est choisie. */
export function filterCard(groupLabel: string, label: string) {
  const group = screen.getByRole('group', { name: groupLabel })
  const button = within(group).getByText(label).closest('button')!
  return {
    button,
    count: Number(button.lastElementChild!.textContent!.replace(/\s/g, '')),
    isActive: button.getAttribute('aria-pressed') === 'true',
  }
}

/** Ouvre la bulle « Filtrer » et rend ses groupes de choix. */
export async function openFilters(user: UserEvent) {
  await user.click(screen.getByRole('button', { name: /^Filtrer/ }))
  const bubble = await screen.findByRole('dialog')
  const choices = (group: string) => within(within(bubble).getByRole('group', { name: group })).getAllByRole('button')
  return {
    /** Libellés d'un groupe, avec leur nombre s'il est affiché : ["Toutes", "2026"] ou ["Annulées 0"]. */
    labels: (group: string) => choices(group).map((button) => Array.from(button.childNodes, (node) => node.textContent).join(' ').trim()),
    choose: (group: string, label: string) => user.click(choices(group).find((button) => button.firstChild!.textContent === label)!),
    close: async () => {
      await user.keyboard('{Escape}')
      await waitFor(() => { if (screen.queryByRole('dialog')) throw new Error('La bulle « Filtrer » est restée ouverte') })
    },
  }
}

/** Choisit une valeur dans une liste déroulante (le tri d'une liste, par exemple). */
export async function chooseOption(user: UserEvent, label: string, option: string) {
  await user.click(screen.getByRole('combobox', { name: label }))
  await user.click(await screen.findByRole('option', { name: option }))
}

/** Ouvre le menu « … » d'une ligne et rend les actions proposées. L'aperçu de la ligne choisie porte le même menu : le premier suffit. */
export async function openRowMenu(user: UserEvent, name: string | RegExp) {
  await user.click(screen.getAllByRole('button', { name })[0])
  const menu = await screen.findByRole('menu')
  return {
    actions: within(menu).getAllByRole('menuitem').map((item) => item.textContent!.trim()),
    choose: (action: string) => user.click(within(menu).getByRole('menuitem', { name: action })),
  }
}

/** Premier texte de chaque ligne du tableau, dans l'ordre affiché. */
export function rowTitles(table: string) {
  const body = within(screen.getByRole('table', { name: table })).getAllByRole('rowgroup')[1]
  return within(body).getAllByRole('row').map((row) => row.querySelector('[data-slot="row-open"]')?.textContent ?? '')
}
