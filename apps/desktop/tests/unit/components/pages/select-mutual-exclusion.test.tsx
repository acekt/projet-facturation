import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import '@testing-library/jest-dom';
import { FilterSelect } from '@/components/features/common/ListPanel';
import { SortSelect } from '@/components/features/common/SortSelect';
import { installPointerSupport } from '../../../helpers/list-page';

beforeAll(installPointerSupport);
afterEach(cleanup);

const TYPES = [
  { value: 'all', label: 'Tous les types' },
  { value: 'in', label: 'Entrées', count: 3 },
];

function ToolbarSelectPair() {
  const [type, setType] = React.useState('all');
  const [sort, setSort] = React.useState('recent');
  return (
    <div>
      <FilterSelect label="Filtrer par type de mouvement" value={type} onValueChange={setType} options={TYPES} />
      <SortSelect value={sort} onValueChange={setSort} type="currency" />
    </div>
  );
}

const press = (element: HTMLElement) => fireEvent.pointerDown(element, { button: 0, ctrlKey: false, pointerType: 'mouse' });

describe('Exclusion mutuelle des listes déroulantes d’une barre d’outils (filtre et tri)', () => {
  it('ouvrir l’une ferme l’autre', () => {
    render(<ToolbarSelectPair />);
    const typeTrigger = screen.getByRole('combobox', { name: 'Filtrer par type de mouvement' });
    const sortTrigger = screen.getByRole('combobox', { name: 'Trier la liste' });
    const expectOpen = (type: boolean, sort: boolean) => {
      expect(typeTrigger).toHaveAttribute('aria-expanded', String(type));
      expect(sortTrigger).toHaveAttribute('aria-expanded', String(sort));
      expect(screen.queryAllByRole('listbox')).toHaveLength(type || sort ? 1 : 0);
    };
    expectOpen(false, false);

    press(typeTrigger);
    expectOpen(true, false);
    expect(screen.getByText('Entrées (3)')).toBeInTheDocument();

    press(sortTrigger);
    expectOpen(false, true);
    expect(screen.queryByText('Entrées (3)')).not.toBeInTheDocument();
    expect(screen.getByText('Montant décroissant')).toBeInTheDocument();

    press(typeTrigger);
    expectOpen(true, false);
    expect(screen.queryByText('Montant décroissant')).not.toBeInTheDocument();
  });

  it('Échap ferme la liste ouverte', () => {
    render(<ToolbarSelectPair />);
    const typeTrigger = screen.getByRole('combobox', { name: 'Filtrer par type de mouvement' });
    press(typeTrigger);
    expect(typeTrigger).toHaveAttribute('aria-expanded', 'true');

    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });
    expect(typeTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});
