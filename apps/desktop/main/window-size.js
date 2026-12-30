'use strict';

/** Taille pour laquelle les écrans sont dessinés (ADR-0109). Plus petite, chaque page paraît agrandie. */
const DESIGN_SIZE = { width: 1440, height: 900 };

/**
 * Taille d'ouverture de la fenêtre : celle des écrans dessinés, sans dépasser la place libre de l'écran.
 * @param {{ width: number, height: number }} workArea Place libre, barre des tâches déduite.
 * @returns {{ width: number, height: number }}
 */
function openingSize(workArea) {
  return {
    width: Math.min(DESIGN_SIZE.width, workArea.width),
    height: Math.min(DESIGN_SIZE.height, workArea.height),
  };
}

module.exports = { openingSize };
