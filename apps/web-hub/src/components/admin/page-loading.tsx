"use client";

import { usePathname } from "next/navigation";
import { PhotoPage } from "@workspace/ui/components/photo-hero";
import { cn } from "@workspace/ui/lib/utils";
import { isPhotoPage } from "@/lib/navigation";
import { HubPage } from "./hub-page";

const Bone = ({ className }: { className?: string }) => <div className={cn("rounded-lg bg-neutre-soft", className)} />;
const PhotoBone = ({ className }: { className?: string }) => <div className={cn("rounded-lg bg-white/22", className)} />;

/** Lignes d'une liste en attente : même hauteur que les vraies, la page ne bouge pas à leur arrivée. */
export function ListBones({ rows = 6 }: { rows?: number }) {
  return (
    <div className="panel p-3">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex h-[62px] items-center gap-3.5 px-3">
          <Bone className="size-[38px] shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-2">
            <Bone className="h-3.5 w-2/5" />
            <Bone className="h-3 w-1/4" />
          </div>
          <Bone className="h-7 w-24 rounded-full" />
        </div>
      ))}
    </div>
  );
}

/** Page posée sur la photo, en attente de ses données. */
export function PhotoPageLoading() {
  return (
    <div role="status" aria-label="Chargement de la page" className="flex min-h-0 flex-1 animate-pulse flex-col motion-reduce:animate-none">
      <PhotoPage
        hero={
          <div className="space-y-3 pb-3">
            <PhotoBone className="h-10 w-72 max-w-full" />
            <PhotoBone className="h-5 w-96 max-w-full" />
            <PhotoBone className="h-5 w-64 max-w-full" />
            <PhotoBone className="h-11 w-52 max-w-full" />
          </div>
        }
        slab={<div className="panel h-[146px] max-sm:h-[240px]" />}
      >
        <div className="grid gap-5 pt-5 lg:grid-cols-[minmax(0,1fr)_336px]">
          <ListBones />
          <div className="space-y-5 max-lg:hidden">
            <div className="panel h-[240px]" />
            <div className="panel h-[180px]" />
          </div>
        </div>
      </PhotoPage>
    </div>
  );
}

/** Page courante en attente : titre, cartes de tri, liste. */
export function ListPageLoading() {
  return (
    <HubPage>
      <div role="status" aria-label="Chargement de la page" className="animate-pulse space-y-5 motion-reduce:animate-none">
        <div className="flex min-h-[72px] items-center gap-4">
          <Bone className="size-[64px] shrink-0 rounded-2xl" />
          <div className="space-y-2.5">
            <Bone className="h-7 w-56" />
            <Bone className="h-4 w-80 max-w-full" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => <div key={i} className="panel h-[84px]" />)}
        </div>
        <ListBones />
      </div>
    </HubPage>
  );
}

/** Attente entre deux pages : elle a déjà la forme de la page demandée. */
export function HubPageLoading() {
  const pathname = usePathname();
  return isPhotoPage(pathname) ? <PhotoPageLoading /> : <ListPageLoading />;
}
