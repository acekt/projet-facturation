import { cn } from "@workspace/ui/lib/utils";

/** Page courante du Hub : elle défile sous la barre du haut. Les pages posées sur la photo utilisent `PhotoPage`. */
export function HubPage({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain bg-background">
      <div className={cn("mx-auto w-full max-w-[1400px] space-y-5 px-(--page) pt-1 pb-8", className)}>{children}</div>
    </div>
  );
}
