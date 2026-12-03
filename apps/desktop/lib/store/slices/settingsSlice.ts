"use client";

import { StateCreator } from "zustand";
import { Settings, ViewFormat, DEFAULT_SETTINGS } from "../types";

export interface SettingsSlice {
  settings: Settings;
  viewFormat: ViewFormat;
  readNotificationIds: string[];
  setSettings: (settings: Settings) => void;
  updateSettings: (updates: Partial<Settings>) => void;
  setViewFormat: (
    page: keyof ViewFormat,
    format: ViewFormat[keyof ViewFormat]
  ) => void;
  markNotificationRead: (id: string) => void;
  toggleNotificationRead: (id: string) => void;
  markAllNotificationsRead: (ids: string[]) => void;
  resetNotificationsReadState: () => void;
}

export const createSettingsSlice: StateCreator<SettingsSlice, [], [], SettingsSlice> = (set) => ({
  settings: DEFAULT_SETTINGS,
  viewFormat: {
    quotes: "table",
    invoices: "table",
    clients: "block",
    services: "block",
    creditNotes: "horizontal",
  },
  readNotificationIds: [],

  setSettings: (settings) => set({ settings }),

  updateSettings: (updates) =>
    set((state) => ({ settings: { ...state.settings, ...updates } })),

  setViewFormat: (page, format) =>
    set((state) => ({
      viewFormat: { ...state.viewFormat, [page]: format },
    })),

  markNotificationRead: (id) =>
    set((state) => ({
      readNotificationIds: state.readNotificationIds.includes(id)
        ? state.readNotificationIds
        : [...state.readNotificationIds, id],
    })),

  toggleNotificationRead: (id) =>
    set((state) => ({
      readNotificationIds: state.readNotificationIds.includes(id)
        ? state.readNotificationIds.filter((item) => item !== id)
        : [...state.readNotificationIds, id],
    })),

  markAllNotificationsRead: (ids) =>
    set((state) => ({
      readNotificationIds: Array.from(new Set([...state.readNotificationIds, ...ids])),
    })),

  resetNotificationsReadState: () => set({ readNotificationIds: [] }),
});
