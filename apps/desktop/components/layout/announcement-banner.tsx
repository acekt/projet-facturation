"use client";

import * as React from "react";
import { AlertCircle, AlertTriangle, Info, Wrench, type LucideIcon } from "lucide-react";
import { NoticeBar, type NoticeTone } from "@/components/layout/notice-bar";
import { getDesktopAnnouncementsAction } from "@/app/actions/hub.actions";
import type { HubAnnouncement } from "@/lib/api/hub-cache";

const LEVELS: Record<string, { tone: NoticeTone; icon: LucideIcon }> = {
  critical: { tone: "danger", icon: AlertCircle },
  warning: { tone: "warning", icon: AlertTriangle },
  maintenance: { tone: "maintenance", icon: Wrench },
  info: { tone: "info", icon: Info },
};

let globalAnnouncementsFetched = false;
let globalLastAnnouncementsAt = 0;

export function AnnouncementBanner() {
  const [announcements, setAnnouncements] = React.useState<HubAnnouncement[]>([]);
  const [dismissedIds, setDismissedIds] = React.useState<Set<string>>(new Set());

  const refreshAnnouncements = React.useCallback(async (force = false) => {
    const now = Date.now();
    if (!force && globalAnnouncementsFetched && now - globalLastAnnouncementsAt < 60_000) {
      return;
    }
    globalAnnouncementsFetched = true;
    globalLastAnnouncementsAt = now;
    try {
      const res = await getDesktopAnnouncementsAction();
      if (res.success && Array.isArray(res.data)) {
        setAnnouncements(res.data);
      }
    } catch (err) {
      console.warn("[AnnouncementBanner] Erreur chargement annonces:", err);
    }
  }, []);

  React.useEffect(() => {
    refreshAnnouncements();
    const onRefresh = () => refreshAnnouncements(true);
    window.addEventListener("facturier:data-refresh", onRefresh);
    window.addEventListener("facturier:hub-refresh", onRefresh);
    return () => {
      window.removeEventListener("facturier:data-refresh", onRefresh);
      window.removeEventListener("facturier:hub-refresh", onRefresh);
    };
  }, [refreshAnnouncements]);

  const activeAnnouncement = announcements.find((a) => !dismissedIds.has(a.id));

  if (!activeAnnouncement) return null;

  const { tone, icon } = LEVELS[activeAnnouncement.level] ?? LEVELS.info;

  return (
    <NoticeBar
      key={activeAnnouncement.id}
      tone={tone}
      icon={icon}
      role={activeAnnouncement.level === "critical" ? "alert" : "status"}
      onDismiss={() => setDismissedIds((prev) => new Set([...prev, activeAnnouncement.id]))}
      dismissLabel="Fermer l'annonce"
    >
      <strong className="mr-2 font-bold">{activeAnnouncement.title}</strong>
      <span>{activeAnnouncement.body}</span>
    </NoticeBar>
  );
}
