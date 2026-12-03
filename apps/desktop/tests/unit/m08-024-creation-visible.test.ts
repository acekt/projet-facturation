/**
 * M08-024 (signalée le 2026-11-23) : « lorsque je crée un client, un service… ça ne s'affiche pas ».
 * Reproduit dans l'application construite : la création aboutissait (compteur 24 → 25), mais le nouvel
 * élément était ajouté en FIN de liste, donc sur la dernière page, alors que la page 1 restait affichée.
 * Après rechargement, le serveur triait par nom et l'élément « réapparaissait ».
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { insertByName } from '@/lib/store/insertByName';
import { useRevealCreated } from '@/hooks/use-reveal-created';
import { useStore } from '@/lib/store';

const named = (id: string, name: string) => ({ id, name });

describe('M08-024 — insertion à la place alphabétique (ordre du serveur)', () => {
  it('insère au milieu, en tête et en fin selon le nom', () => {
    const list = [named('1', 'Airtel'), named('2', 'BGFI'), named('3', 'Total')];
    expect(insertByName(list, named('n', 'Client Repro')).map((c) => c.name)).toEqual(['Airtel', 'BGFI', 'Client Repro', 'Total']);
    expect(insertByName(list, named('n', 'Aaa')).map((c) => c.name)[0]).toBe('Aaa');
    expect(insertByName(list, named('n', 'Zeta')).map((c) => c.name).at(-1)).toBe('Zeta');
  });

  it('suit la comparaison binaire de SQLite (majuscules avant minuscules)', () => {
    const list = [named('1', 'Bolloré'), named('2', 'emma'), named('3', 'jury')];
    expect(insertByName(list, named('n', 'Client')).map((c) => c.name)).toEqual(['Bolloré', 'Client', 'emma', 'jury']);
  });

  it('ne duplique pas un élément déjà présent (même identifiant)', () => {
    const list = [named('1', 'Airtel'), named('2', 'BGFI')];
    expect(insertByName(list, named('2', 'BGFI')).length).toBe(2);
  });
});

describe('M08-024 — le magasin place les nouveaux clients et services à leur rang', () => {
  beforeEach(() => useStore.setState({ clients: [], services: [] } as never));

  it('addClient et addService n\'ajoutent plus en fin de liste', () => {
    const base = Array.from({ length: 20 }, (_, i) => ({ id: `c${i}`, name: `Société ${String(i).padStart(2, '0')}` }));
    useStore.setState({ clients: base, services: base } as never);
    useStore.getState().addClient({ id: 'new', name: 'Alpha Nouveau' } as never);
    useStore.getState().addService({ id: 'new', name: 'Alpha Nouveau' } as never);
    expect(useStore.getState().clients[0].id).toBe('new');
    expect(useStore.getState().services[0].id).toBe('new');
  });
});

describe('M08-024 — la page du nouvel élément est affichée', () => {
  const items = Array.from({ length: 25 }, (_, i) => ({ id: `i${i}` }));

  it('sélectionne la page qui contient l\'élément créé', () => {
    let page = 1;
    const { result } = renderHook(() => useRevealCreated(items, 9, (p) => { page = p; }));
    act(() => result.current('i20'));
    expect(page).toBe(3);
  });

  it('fait défiler l\'écran jusqu\'au nouvel élément de la page', async () => {
    const element = document.createElement('div');
    element.setAttribute('data-entity-id', 'i20');
    const scrollIntoView = vi.fn();
    (element as unknown as { scrollIntoView: typeof scrollIntoView }).scrollIntoView = scrollIntoView;
    document.body.appendChild(element);
    const { result } = renderHook(() => useRevealCreated(items, 9, () => {}));
    act(() => result.current('i20'));
    await act(() => new Promise((r) => setTimeout(r, 300)));
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
    element.remove();
  });

  it('attend que la liste affichée soit à jour (recherche temporisée, ajout pas encore visible)', () => {
    let page = 1;
    const { result, rerender } = renderHook(
      ({ list, ready }) => useRevealCreated(list, 9, (p) => { page = p; }, ready),
      { initialProps: { list: items.slice(0, 10), ready: false } }
    );
    act(() => result.current('i20'));
    expect(page).toBe(1);
    rerender({ list: items, ready: false });
    expect(page).toBe(1);
    rerender({ list: items, ready: true });
    expect(page).toBe(3);
  });
});
