"use client";

import { StateCreator } from "zustand";
import { Settings, ViewFormat, DEFAULT_SETTINGS } from "../types";

export interface SettingsSlice {
  settings: Settings;
  viewFormat: ViewFormat;
  /** Notifications lues par l'utilisateur CONNECTÉ (vue de travail). */
  readNotificationIds: string[];
  /**
   * Notifications lues, par utilisateur (mission 09, lot 5). Seul ce champ est enregistré sur le poste :
   * sur un poste partagé, ce qu'un collègue a lu ne disparaît plus pour les autres.
   */
  readNotificationIdsByUser: Record<string, string[]>;
  /** Utilisateur dont `readNotificationIds` reflète l'état (null avant la connexion). */
  notificationReadOwnerId: string | null;
  setSettings: (settings: Settings) => void;
  updateSettings: (updates: Partial<Settings>) => void;
  setViewFormat: (
    page: keyof ViewFormat,
    format: ViewFormat[keyof ViewFormat]
  ) => void;
  /** Charge l'état « lu » de l'utilisateur qui vient de se connecter. */
  loadNotificationReadStateForUser: (userId: string | null) => void;
  markNotificationRead: (id: string) => void;
  toggleNotificationRead: (id: string) => void;
  markAllNotificationsRead: (ids: string[]) => void;
  resetNotificationsReadState: () => void;
  /**
   * Oublie les alertes lues qui n'existent plus (ADR-0106). Sans cela, un article lu une fois en rupture n'était plus
   * jamais signalé, même après un réapprovisionnement suivi d'une nouvelle rupture.
   */
  pruneReadNotifications: (activeIds: string[]) => void;
}

/** Met à jour la vue de travail ET la liste enregistrée de l'utilisateur courant. */
function withReadIds(state: SettingsSlice, next: string[]): Partial<SettingsSlice> {
  const owner = state.notificationReadOwnerId;
  return {
    readNotificationIds: next,
    readNotificationIdsByUser: owner
      ? { ...state.readNotificationIdsByUser, [owner]: next }
      : state.readNotificationIdsByUser,
  };
}

export const createSettingsSlice: StateCreator<SettingsSlice, [], [], SettingsSlice> = (set) => ({
  settings: DEFAULT_SETTINGS,
  viewFormat: {
    quotes: "table",
    invoices: "table",
    clients: "table",
    services: "table",
    creditNotes: "table",
  },
  readNotificationIds: [],
  readNotificationIdsByUser: {},
  notificationReadOwnerId: null,

  setSettings: (settings) => set({ settings }),

  updateSettings: (updates) =>
    set((state) => ({ settings: { ...state.settings, ...updates } })),

  setViewFormat: (page, format) =>
    set((state) => ({
      viewFormat: { ...state.viewFormat, [page]: format },
    })),

  loadNotificationReadStateForUser: (userId) =>
    set((state) => {
      if (!userId) return { notificationReadOwnerId: null, readNotificationIds: [] };
      if (state.notificationReadOwnerId === userId) return {};
      const stored = state.readNotificationIdsByUser[userId];
      // Première ouverture après la mise à jour : l'ancien état global du poste est repris pour le premier
      // utilisateur, une seule fois ; les suivants partent d'une liste vide.
      const initial = stored ?? (Object.keys(state.readNotificationIdsByUser).length === 0 ? state.readNotificationIds : []);
      return {
        notificationReadOwnerId: userId,
        readNotificationIds: initial,
        readNotificationIdsByUser: { ...state.readNotificationIdsByUser, [userId]: initial },
      };
    }),

  markNotificationRead: (id) =>
    set((state) =>
      state.readNotificationIds.includes(id) ? {} : withReadIds(state, [...state.readNotificationIds, id])
    ),

  toggleNotificationRead: (id) =>
    set((state) =>
      withReadIds(
        state,
        state.readNotificationIds.includes(id)
          ? state.readNotificationIds.filter((item) => item !== id)
          : [...state.readNotificationIds, id]
      )
    ),

  markAllNotificationsRead: (ids) =>
    set((state) => withReadIds(state, Array.from(new Set([...state.readNotificationIds, ...ids])))),

  resetNotificationsReadState: () => set((state) => withReadIds(state, [])),

  pruneReadNotifications: (activeIds) =>
    set((state) => {
      const active = new Set(activeIds);
      const next = state.readNotificationIds.filter((id) => active.has(id));
      return next.length === state.readNotificationIds.length ? {} : withReadIds(state, next);
    }),
});
