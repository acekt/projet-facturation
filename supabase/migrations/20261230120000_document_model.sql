-- =============================================================================
-- Modèle et couleur de la feuille A4, communs à tous les postes (ADR-0110)
-- =============================================================================
-- Chaque entreprise choisit l'aspect de ses factures, devis et avoirs. Le choix est enregistré sur le poste, puis
-- partagé avec ses autres postes par la synchronisation.
-- Deux colonnes vides : aucune ligne existante n'est modifiée, et sans choix la feuille reste celle d'origine.
-- Un poste à jour se synchronise aussi avant cette migration : il garde son choix pour lui, puis l'envoie de
-- lui-même dès que les colonnes existent.
-- Rejouable sans risque.
-- =============================================================================
alter table public.tenant_settings
  add column if not exists document_model text,
  add column if not exists document_color text;

comment on column public.tenant_settings.document_model is
  'Modèle de la feuille A4 (liste : apps/desktop/lib/utils/document-model.ts). Vide : jamais choisi.';
comment on column public.tenant_settings.document_color is
  'Couleur #rrggbb de la feuille A4, ou « auto » pour celle du modèle. Vide : jamais choisie.';

-- L'API lit la structure des tables dans un cache : sans ce signal, elle refuserait encore ces colonnes.
notify pgrst, 'reload schema';
