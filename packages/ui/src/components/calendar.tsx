"use client"

import * as React from "react"
import { DayPicker } from "react-day-picker"
import { fr } from "react-day-picker/locale/fr"
import { cn } from "@workspace/ui/lib/utils"
import { buttonVariants } from "@workspace/ui/components/button"

export type CalendarProps = React.ComponentProps<typeof DayPicker>

/**
 * Calendrier commun (ADR-0106). `fr` vient de react-day-picker : la langue de date-fns laisse les boutons en anglais
 * (« Go to the Previous Month »). Le mois et l'année se choisissent dans une liste.
 */
function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  captionLayout = "dropdown",
  startMonth,
  endMonth,
  ...props
}: CalendarProps) {
  const year = new Date().getFullYear()
  return (
    <DayPicker
      locale={fr}
      showOutsideDays={showOutsideDays}
      captionLayout={captionLayout}
      startMonth={startMonth ?? new Date(year - 10, 0)}
      endMonth={endMonth ?? new Date(year + 5, 11)}
      className={cn("p-3.5", className)}
      classNames={{
        months: "relative flex flex-col sm:flex-row gap-2",
        month: "flex flex-col gap-3",
        nav: "absolute inset-x-0 top-0 flex items-center justify-between",
        button_previous: cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), "aria-disabled:opacity-30"),
        button_next: cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), "aria-disabled:opacity-30"),
        chevron: "size-4 fill-current",
        month_caption: "flex h-9 items-center justify-center px-10",
        dropdowns: "flex items-center justify-center gap-1",
        dropdown_root:
          "relative rounded-md hover:bg-primary-light has-focus-visible:outline-3 has-focus-visible:outline-ring",
        dropdown: "absolute inset-0 w-full cursor-pointer opacity-0 bg-popover text-popover-foreground",
        caption_label: cn(
          "text-sm font-semibold first-letter:uppercase",
          captionLayout !== "label" && "flex h-9 items-center gap-0.5 pl-2.5 pr-1.5 [&>svg]:text-muted-foreground"
        ),
        month_grid: "w-full border-collapse",
        weekdays: "flex",
        weekday: "w-9 text-center text-xs font-medium text-muted-foreground",
        week: "flex w-full mt-1",
        day: "group/day relative p-0 text-center text-sm",
        day_button: cn(
          buttonVariants({ variant: "ghost" }),
          "size-9 rounded-md p-0 font-medium tabular-nums",
          "group-data-[selected]/day:bg-primary group-data-[selected]/day:text-primary-foreground group-data-[selected]/day:hover:bg-primary group-data-[selected]/day:hover:text-primary-foreground"
        ),
        selected: "",
        today:
          "[&:not([data-selected])>button]:font-semibold [&:not([data-selected])>button]:text-primary [&:not([data-selected])>button]:ring-1 [&:not([data-selected])>button]:ring-inset [&:not([data-selected])>button]:ring-primary/40",
        outside: "text-muted-foreground opacity-50",
        disabled: "text-muted-foreground opacity-50",
        hidden: "invisible",
        ...classNames,
      }}
      {...props}
    />
  )
}
Calendar.displayName = "Calendar"

export { Calendar }
