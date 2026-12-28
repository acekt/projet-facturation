"use client"

import * as React from "react"
import { cn, formatCurrency } from "../lib/utils"

export function DataTable({
  children,
  className,
  ...props
}: React.ComponentProps<"table">) {
  return (
    <div
      data-slot="data-table-container"
      className={cn(
        "flex flex-col flex-1 min-h-0 overflow-hidden bg-transparent",
        className
      )}
    >
      <div
        data-slot="data-table-scroll-container"
        className="flex-1 min-h-0 overflow-y-auto overflow-x-auto overscroll-contain relative"
      >
        <table className="w-full caption-bottom text-sm" {...props}>
          {children}
        </table>
      </div>
    </div>
  )
}

export function DataTableHead({
  children,
  className,
  ...props
}: React.ComponentProps<"thead">) {
  return (
    <thead
      className={cn(
        "sticky top-0 z-10 bg-slate-50/90 dark:bg-slate-900/90 backdrop-blur-xs border-b border-slate-200/70 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500",
        className
      )}
      {...props}
    >
      {children}
    </thead>
  )
}

export function DataTableBody({
  children,
  className,
  ...props
}: React.ComponentProps<"tbody">) {
  return (
    <tbody className={cn("divide-y divide-border", className)} {...props}>
      {children}
    </tbody>
  )
}

export function DataTableRow({
  children,
  className,
  ...props
}: React.ComponentProps<"tr">) {
  return (
    <tr
      className={cn(
        "group/row hover:bg-blue-50/40 dark:hover:bg-slate-800/50 transition-colors duration-150",
        className
      )}
      {...props}
    >
      {children}
    </tr>
  )
}

export interface CellProps extends React.ComponentProps<"th"> {
  align?: "left" | "center" | "right"
  /** En-tête de la colonne d'actions figée à droite (voir ActionsCell). */
  stickyEnd?: boolean
}

export function DataTableHeaderCell({
  children,
  className,
  align = "left",
  scope = "col",
  stickyEnd = false,
  ...props
}: CellProps) {
  return (
    <th
      scope={scope}
      className={cn(
        "px-3.5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider whitespace-nowrap",
        align === "right" && "text-right",
        align === "center" && "text-center",
        stickyEnd && "sticky right-0 z-[1] bg-slate-50 dark:bg-slate-900",
        className
      )}
      {...props}
    >
      {children}
    </th>
  )
}

export function DataTableCell({
  children,
  className,
  align = "left",
  truncate,
  ...props
}: React.ComponentProps<"td"> & { align?: "left" | "center" | "right"; truncate?: boolean }) {
  return (
    <td
      className={cn(
        "px-3.5 py-2.5 text-sm font-medium text-foreground align-middle",
        align === "right" && "text-right",
        align === "center" && "text-center",
        truncate && "truncate max-w-[260px]",
        className
      )}
      {...props}
    >
      {children}
    </td>
  )
}

export function ReferenceCell({
  children,
  className,
  align = "left",
  ...props
}: React.ComponentProps<"td"> & { align?: "left" | "center" | "right" }) {
  return (
    <td
      className={cn(
        "px-3.5 py-2.5 text-xs font-mono font-semibold tracking-normal tabular-nums whitespace-nowrap text-foreground align-middle",
        align === "right" && "text-right",
        align === "center" && "text-center",
        className
      )}
      {...props}
    >
      {children}
    </td>
  )
}

export function DateCell({
  children,
  className,
  align = "left",
  ...props
}: React.ComponentProps<"td"> & { align?: "left" | "center" | "right" }) {
  return (
    <td
      className={cn(
        "px-3.5 py-2.5 text-xs font-normal tabular-nums whitespace-nowrap text-muted-foreground align-middle",
        align === "right" && "text-right",
        align === "center" && "text-center",
        className
      )}
      {...props}
    >
      {children}
    </td>
  )
}

export function TruncatedTextCell({
  children,
  className,
  align = "left",
  title,
  ...props
}: React.ComponentProps<"td"> & { align?: "left" | "center" | "right" }) {
  const resolvedTitle =
    title ??
    (typeof children === "string" || typeof children === "number"
      ? String(children)
      : undefined)

  return (
    <td
      title={resolvedTitle}
      className={cn(
        "px-3.5 py-2.5 text-sm text-foreground align-middle min-w-[140px] max-w-[260px]",
        align === "right" && "text-right",
        align === "center" && "text-center",
        className
      )}
      {...props}
    >
      <div className="line-clamp-2 leading-snug break-words">{children}</div>
    </td>
  )
}

export function AmountCell({
  children,
  className,
  amount,
  ...props
}: React.ComponentProps<"td"> & { amount?: number }) {
  return (
    <td
      className={cn(
        "px-3.5 py-2.5 text-sm text-right font-sans tabular-nums font-bold tracking-normal whitespace-nowrap text-foreground align-middle",
        className
      )}
      {...props}
    >
      {amount !== undefined && amount !== null ? formatCurrency(Number(amount)) : children}
    </td>
  )
}

export function ActionsCell({
  children,
  className,
  ...props
}: React.ComponentProps<"td">) {
  return (
    <td
      className={cn(
        // Colonne d'actions figée à droite (audit 24/12) : sur un écran de 1280 px, elle sortait de la zone visible
        // dès qu'un libellé long (badge « Partiel — Payé… ») élargissait le tableau.
        "px-3.5 py-2.5 text-sm align-middle text-right whitespace-nowrap sticky right-0 z-[1] bg-card shadow-[-6px_0_6px_-6px_rgba(15,23,42,0.18)]",
        // Fond opaque (le texte défile dessous) : la teinte de survol de la ligne se pose par-dessus, sinon la case
        // restait claire au bout d'une ligne surlignée.
        "group-hover/row:bg-linear-to-r from-blue-50/40 to-blue-50/40 dark:from-slate-800/50 dark:to-slate-800/50",
        className
      )}
      {...props}
    >
      {children}
    </td>
  )
}
