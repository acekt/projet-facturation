"use client"

import { SheetBank, SheetClient, SheetItems, SheetLegal, SheetLines, SheetLogo, SheetMark, SheetNote, SheetPair, SheetSequence, SheetSignature, SheetWords, type SheetModelProps } from "./parts"

/** Filet double, épais puis fin. */
const RULE = "h-[4px] border-t-[1.5px] border-b border-(--a4-ink)"

/** Composition centrée autour du nom de la maison, en caractères classiques. */
export function Elegant({ sheet: s }: SheetModelProps) {
  const { company } = s
  return (
    <>
      <div className="flex flex-col items-center text-center text-[12px] leading-snug">
        <SheetLogo src={s.logo} className="max-h-[16mm] max-w-[60mm]" />
        <p className="pt-2.5 text-[24px] leading-tight text-(--a4-ink)">{company.name}</p>
        <p className="pt-0.5 text-(--a4-muted)">{[company.legalForm, company.address].filter(Boolean).join(", ")}</p>
        <p className="text-(--a4-muted)">
          <SheetSequence parts={[company.phone, company.email]} />
        </p>
      </div>

      {/* Triptyque : le client, le document, les dates. */}
      <div className={`mt-4 ${RULE}`} />
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-6 border-b border-(--a4-line) py-3 text-[12px] leading-snug">
        <div className="min-w-0">
          <p className="text-(--a4-muted) italic">Client</p>
          <SheetClient client={s.client} nameClassName="text-[15.5px] font-normal text-(--a4-ink)" />
        </div>
        <div className="flex flex-col items-center text-center">
          <p className="text-[36px] leading-none text-(--a4-ink) italic">{s.title}</p>
          <p className="pt-2 text-[13.5px]">{s.number}</p>
          <SheetMark mark={s.mark} className="mt-2" />
        </div>
        <div className="space-y-1.5 text-right">
          {s.dates.map(({ label, value }) => (
            <div key={label}>
              <p className="text-(--a4-muted) italic">{label}</p>
              <p className="text-[14px]">{value}</p>
            </div>
          ))}
        </div>
      </div>

      {s.subject && (
        <p className="pt-3 text-center text-[14px] leading-snug">
          <span className="text-(--a4-muted) italic">{s.subject.label}&nbsp;: </span>
          {s.subject.value}
        </p>
      )}

      <SheetItems
        items={s.items}
        className="mt-1.5 text-[12px]"
        headClassName="border-b border-(--a4-ink) text-[13px] font-normal text-(--a4-ink) italic"
        cellClassName="border-b border-(--a4-line) py-1.5"
      />

      <div className="closing-block flex items-start justify-between gap-12 pt-4 text-[12px]">
        <div className="min-w-0 flex-1 space-y-3 leading-snug">
          <SheetWords inWords={s.inWords} className="text-[12.5px] italic" />
          <SheetBank bank={s.bank} titleClassName="text-[13px] font-normal italic" valueClassName="font-normal" />
          <SheetNote notes={s.notes} titleClassName="text-[13px] font-normal italic" />
          <SheetSignature titleClassName="text-[13px] font-normal text-(--a4-ink) italic" />
        </div>
        <div className="w-[80mm] shrink-0">
          <SheetLines lines={s.amounts} rowClassName="py-[3px]" />
          <div className={`mt-2 ${RULE}`} />
          <SheetPair
            line={s.total}
            className="border-b border-(--a4-ink) py-2.5 text-(--a4-ink)"
            labelClassName="text-[14px] italic"
            valueClassName="text-[22px] leading-none font-bold"
          />
          <SheetLines lines={s.settled} className="pt-2" rowClassName="py-0.5" />
          <SheetPair line={s.remaining} className="mt-1 text-[14px] font-bold" />
        </div>
      </div>

      <SheetLegal legal={s.legal} className="border-t border-(--a4-line) text-center text-[10px]" />
    </>
  )
}
