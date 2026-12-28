import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatNumberOnly(value: number): string {
  return new Intl.NumberFormat("fr-FR", {
    style: "decimal",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })
    .format(Math.round(value || 0))
    .replace(/[\u00a0\u202f ]/g, "\u202F")
}

export function formatCurrency(value: number) {
  return `${formatNumberOnly(value)} FCFA`
}

export function formatShortCurrency(value: number) {
  return formatCurrency(value)
}

export function getLocalTodayIso(d: Date = new Date()): string {
  const safeDate = isNaN(d.getTime()) ? new Date() : d
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Libreville",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(safeDate)
    const year = parts.find((p) => p.type === "year")?.value
    const month = parts.find((p) => p.type === "month")?.value
    const day = parts.find((p) => p.type === "day")?.value
    if (year && month && day) return `${year}-${month}-${day}`
  } catch {
    // Fallback sur la date locale du système si le fuseau IANA est indisponible
  }
  const year = safeDate.getFullYear()
  const month = String(safeDate.getMonth() + 1).padStart(2, "0")
  const day = String(safeDate.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

export function formatDate(input: string | Date | null | undefined): string {
  if (!input) return ""
  if (input instanceof Date) {
    if (isNaN(input.getTime())) return ""
    try {
      return new Intl.DateTimeFormat("fr-FR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        timeZone: "Africa/Libreville",
      }).format(input)
    } catch {
      return new Intl.DateTimeFormat("fr-FR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      }).format(input)
    }
  }

  const raw = String(input).trim()
  if (!raw) return ""

  if (/^\d{2}\/\d{2}\/\d{4}$/.test(raw)) {
    return raw
  }

  // Instant complet avec fuseau (« …T23:30:00Z ») : sa date est celle du Gabon, pas celle du temps universel.
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:?\d{2})$/.test(raw)) {
    const instant = new Date(raw)
    if (!isNaN(instant.getTime())) return formatDate(instant)
  }

  const isoPrefix = raw.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (isoPrefix) {
    return `${isoPrefix[3]}/${isoPrefix[2]}/${isoPrefix[1]}`
  }

  const date = new Date(raw)
  if (isNaN(date.getTime())) return raw
  try {
    return new Intl.DateTimeFormat("fr-FR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone: "Africa/Libreville",
    }).format(date)
  } catch {
    return new Intl.DateTimeFormat("fr-FR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(date)
  }
}

export function parseDateInputToIso(input: string | Date | null | undefined): string {
  if (!input) return ""
  if (input instanceof Date) {
    if (isNaN(input.getTime())) return ""
    return getLocalTodayIso(input)
  }
  const raw = String(input).trim()
  if (!raw) return ""
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw

  const isoPrefix = raw.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (isoPrefix) {
    return `${isoPrefix[1]}-${isoPrefix[2]}-${isoPrefix[3]}`
  }

  const frMatch = raw.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/)
  if (frMatch) {
    return `${frMatch[3]}-${frMatch[2]}-${frMatch[1]}`
  }

  const date = new Date(raw)
  if (isNaN(date.getTime())) return raw
  return getLocalTodayIso(date)
}

