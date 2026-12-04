"use client";

import { StateCreator } from "zustand";
import type { DashboardMetricsResponse } from "@/lib/types/api";
import { User } from "../types";

export interface AuthSlice {
  user: User | null;
  isAuthenticated: boolean;
  isDataLoaded: boolean;
  dashboardMetrics: DashboardMetricsResponse | null;

  setIsDataLoaded: (isDataLoaded: boolean) => void;
  setDashboardMetrics: (dashboardMetrics: DashboardMetricsResponse | null) => void;
  setUser: (user: User | null) => void;
}

export const createAuthSlice: StateCreator<AuthSlice, [], [], AuthSlice> = (set) => ({
  user: null,
  isAuthenticated: false,
  isDataLoaded: false,
  dashboardMetrics: null,

  setIsDataLoaded: (isDataLoaded) => set({ isDataLoaded }),
  setDashboardMetrics: (dashboardMetrics) => set({ dashboardMetrics }),
  setUser: (user) => {
    set({ user, isAuthenticated: !!user });
  },
});
