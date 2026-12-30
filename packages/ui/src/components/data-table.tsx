"use client"

import * as React from "react"
import { cn, formatCurrency } from "../lib/utils"

export function DataTable({
  children,
  className,
  variant = "grid",
  ...props
}: React.ComponentProps<"table"> & {
  /** `list` : lignes espacées et arrondies, à cliquer (voir `LeadCell`). `grid` : lignes séparées par un trait. */
  variant?: "grid" | "list"
}) {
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
        className={cn("flex-1 min-h-0 overflow-y-auto overflow-x-auto overscroll-contain relative", variant === "list" && "px-2.5 pb-2")}
      >
        <table className={cn("w-full caption-bottom text-sm", variant === "list" && "list-table")} {...props}>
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
        "sticky top-0 z-10 bg-card text-xs font-semibold text-muted-foreground shadow-[0_1px_0_0_var(--border)]",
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
  selected,
  ...props
}: React.ComponentProps<"tr"> & { selected?: boolean }) {
  return (
    <tr
      data-selected={selected ? "true" : undefined}
      className={cn(
        "group/row transition-colors duration-150 hover:bg-surface-hover",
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
        "h-11 px-3.5 text-left text-xs font-semibold whitespace-nowrap",
        align === "right" && "text-right",
        align === "center" && "text-center",
        stickyEnd && "sticky right-0 z-[1] bg-card",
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
        "px-3.5 py-3 text-sm font-medium text-foreground align-middle",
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
        "px-3.5 py-3 text-sm font-semibold tabular-nums whitespace-nowrap text-foreground align-middle",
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
        "px-3.5 py-3 text-sm font-normal tabular-nums whitespace-nowrap text-muted-foreground align-middle",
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
        "px-3.5 py-3 text-sm text-foreground align-middle min-w-[140px] max-w-[260px]",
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
        "px-3.5 py-3 text-[15px] text-right tabular-nums font-bold whitespace-nowrap text-foreground align-middle",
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
      data-slot="actions"
      className={cn(
        // Colonne d'actions figée à droite (audit 24/12) : sur un écran de 1280 px, elle sortait de la zone visible
        // dès qu'un libellé long (badge « Partiel — Payé… ») élargissait le tableau.
        "px-3.5 py-2 text-sm align-middle text-right whitespace-nowrap sticky right-0 z-[1] bg-card shadow-[-8px_0_8px_-8px_rgba(9,24,66,0.16)] transition-colors duration-150",
        // Fond opaque (le texte défile dessous), le même que celui de la ligne survolée.
        "group-hover/row:bg-surface-hover",
        className
      )}
      {...props}
    >
      {children}
    </td>
  )
}
