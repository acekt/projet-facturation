import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import '@testing-library/jest-dom';
import { SortSelect, YearSelect } from '@/components/features/common/SortSelect';

beforeAll(() => {
  if (!HTMLElement.prototype.hasPointerCapture) {
    HTMLElement.prototype.hasPointerCapture = () => false;
  }
  if (!HTMLElement.prototype.releasePointerCapture) {
    HTMLElement.prototype.releasePointerCapture = () => {};
  }
  if (!HTMLElement.prototype.scrollIntoView) {
    HTMLElement.prototype.scrollIntoView = () => {};
  }
  global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(() => {
  cleanup();
});

function ToolbarSelectPair() {
  const [year, setYear] = React.useState('all');
  const [sort, setSort] = React.useState('recent');
  return (
    <div>
      <YearSelect value={year} onValueChange={setYear} />
      <SortSelect value={sort} onValueChange={setSort} type="currency" />
    </div>
  );
}

describe('Exclusion mutuelle des listes déroulantes Select (Année & Tri)', () => {
  it('ferme automatiquement la liste Année lorsqu on ouvre la liste Tri (et inversement)', () => {
    render(<ToolbarSelectPair />);

    const yearTrigger = screen.getByRole('combobox', { name: 'Filtrer par année' });
    const sortTrigger = screen.getAllByRole('combobox')[1];

    expect(yearTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(sortTrigger).toHaveAttribute('aria-expanded', 'false');

    // 1. Ouvrir la liste Année
    fireEvent.pointerDown(yearTrigger, { button: 0, ctrlKey: false, pointerType: 'mouse' });
    expect(yearTrigger).toHaveAttribute('aria-expanded', 'true');
    expect(sortTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getAllByRole('listbox')).toHaveLength(1);
    expect(screen.getByText('Année 2026')).toBeInTheDocument();

    // 2. Ouvrir la liste Tri directement : la liste Année doit se fermer automatiquement
    fireEvent.pointerDown(sortTrigger, { button: 0, ctrlKey: false, pointerType: 'mouse' });
    expect(yearTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(sortTrigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('listbox')).toHaveLength(1);
    expect(screen.queryByText('Année 2026')).not.toBeInTheDocument();
    expect(screen.getByText('Montant décroissant')).toBeInTheDocument();

    // 3. Ré-ouvrir la liste Année directement : la liste Tri doit se fermer automatiquement
    fireEvent.pointerDown(yearTrigger, { button: 0, ctrlKey: false, pointerType: 'mouse' });
    expect(yearTrigger).toHaveAttribute('aria-expanded', 'true');
    expect(sortTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getAllByRole('listbox')).toHaveLength(1);
    expect(screen.getByText('Année 2026')).toBeInTheDocument();
    expect(screen.queryByText('Montant décroissant')).not.toBeInTheDocument();
  });

  it('permet toujours de fermer un Select ouvert via Echap', () => {
    render(<ToolbarSelectPair />);

    const yearTrigger = screen.getByRole('combobox', { name: 'Filtrer par année' });
    fireEvent.pointerDown(yearTrigger, { button: 0, ctrlKey: false, pointerType: 'mouse' });
    expect(yearTrigger).toHaveAttribute('aria-expanded', 'true');

    const listbox = screen.getByRole('listbox');
    fireEvent.keyDown(listbox, { key: 'Escape' });
    expect(yearTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});

