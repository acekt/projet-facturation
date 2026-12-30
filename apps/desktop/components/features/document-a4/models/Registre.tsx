"use client"

import { cn } from "@/lib/utils"
import { SheetBank, SheetClient, SheetItems, SheetLegal, SheetLines, SheetLogo, SheetMark, SheetNote, SheetPair, SheetSequence, SheetSignature, SheetWords, type SheetModelProps } from "./parts"

const WIDTHS: [string, string, string, string] = ["50%", "10%", "19%", "21%"]
const COLUMN = "border-x-(--a4-ink) border-l first:border-l-[1.5px] first:pl-4 last:border-r-[1.5px] last:pr-4"

/** Chaque bloc porte ses bords : un cadre qui entoure tout est mesuré avant la coupure en pages, et finit trop court. */
const BLOCK = "border-x-[1.5px] border-(--a4-ink) text-[12px] leading-snug"

/** Tout est encadré et ligné, colonnes tracées jusqu'aux totaux : la présentation des registres et des marchés publics. */
export function Registre({ sheet: s }: SheetModelProps) {
  const { company } = s
  return (
    <>
      <div className={cn(BLOCK, "flex border-t-[1.5px]")}>
        <div className="flex min-w-0 flex-1 items-center gap-4 px-4 py-3.5">
          <SheetLogo src={s.logo} className="max-h-[18mm] max-w-[40mm] shrink-0" />
          <div className="min-w-0">
            <p className="pb-0.5 text-[18px] leading-tight font-bold break-words text-(--a4-ink)">{company.name}</p>
            <p className="break-words">{[company.legalForm, company.address].filter(Boolean).join(", ")}</p>
            <p>
              <SheetSequence parts={[company.phone, company.email]} />
            </p>
          </div>
        </div>
        <div className="flex w-[66mm] shrink-0 flex-col items-center justify-center border-l border-(--a4-ink) bg-(--a4-soft) px-3 py-3 text-center">
          <p className="text-[27px] leading-none font-bold text-(--a4-ink)">{s.title}</p>
          <p className="pt-2 text-[14px] font-bold">{s.number}</p>
          <SheetMark mark={s.mark} className="mt-2" />
        </div>
      </div>

      <div className={cn(BLOCK, "flex border-t")}>
        <div className="min-w-0 flex-1 px-4 py-2.5">
          <p className="text-(--a4-muted)">Client</p>
          <SheetClient client={s.client} nameClassName="text-[15px]" />
        </div>
        <div className="flex w-[66mm] shrink-0 flex-col border-l border-(--a4-ink)">
          {s.dates.map((line) => (
            <SheetPair
              key={line.label}
              line={line}
              className="flex-1 content-center border-b border-(--a4-ink) px-3 py-2 last:border-b-0"
              labelClassName="text-(--a4-muted)"
              valueClassName="text-[13px] font-bold"
            />
          ))}
        </div>
      </div>

      {s.subject && (
        <p className={cn(BLOCK, "border-t px-4 py-2")}>
          <span className="text-(--a4-muted)">{s.subject.label}&nbsp;: </span>
          <span className="font-bold">{s.subject.value}</span>
        </p>
      )}

      <SheetItems
        items={s.items}
        widths={WIDTHS}
        className="table-fixed text-[12px]"
        headClassName={cn(COLUMN, "border-y border-y-(--a4-ink) bg-(--a4-soft) font-bold")}
        cellClassName={cn(COLUMN, "border-b border-b-(--a4-line) [border-bottom-style:dotted]")}
        frameClassName="border-t border-(--a4-ink)"
      />

      {/* Son trait du haut se pose sur celui qui ferme le tableau, et reste quand ce bloc commence une page. */}
      <div className={cn(BLOCK, "closing-block -mt-px flex border-t border-b-[1.5px]")}>
        <div className="min-w-0 flex-1 space-y-3 px-4 py-3 text-[11.5px]">
          <SheetWords inWords={s.inWords} />
          <SheetBank bank={s.bank} valueClassName="font-bold" />
          <SheetNote notes={s.notes} />
        </div>
        <div className="w-[80mm] shrink-0 border-l border-(--a4-ink)">
          <SheetLines lines={s.amounts} rowClassName="border-b border-dotted border-(--a4-line) px-4 py-1 last:border-b-0" valueClassName="font-bold" />
          <SheetPair
            line={s.total}
            className="border-y border-(--a4-ink) bg-(--a4-soft) px-4 py-2.5 font-bold text-(--a4-ink)"
            labelClassName="text-[13px]"
            valueClassName="text-[19px] leading-none"
          />
          <SheetLines lines={s.settled} rowClassName="border-b border-dotted border-(--a4-line) px-4 py-1" valueClassName="font-bold" />
          <SheetPair line={s.remaining} className="border-b border-(--a4-ink) px-4 py-1.5 text-[14px] font-bold" />
          <SheetSignature className="px-4 pt-2 pb-1.5 text-[11.5px]" lineClassName="border-b-0" />
        </div>
      </div>
      <SheetLegal legal={s.legal} className="mt-0 pt-2 text-center" />
    </>
  )
}
