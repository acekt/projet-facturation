"use client"

import { SheetBank, SheetClient, SheetItems, SheetLegal, SheetLines, SheetLogo, SheetMark, SheetNote, SheetPair, SheetSequence, SheetSignature, SheetWords, type SheetModelProps } from "./parts"

/**
 * Bande de couleur jusqu'aux bords, carte du client à cheval dessus, total qui repart vers le bord droit.
 *
 * Une ombre pleine dépasse la feuille d'un millimètre : l'arrondi au pixel laissait un filet clair au bord, à l'écran comme à
 * l'impression. Élargir les aplats eux-mêmes ferait réduire toute la feuille par Chromium.
 */
export function Bandeau({ sheet: s }: SheetModelProps) {
  const { company } = s
  return (
    <>
      <div className="-mx-[14mm] -mt-[12mm] flex items-start justify-between gap-8 bg-(--a4-fill) px-[14mm] pt-[11mm] pb-[20mm] text-(--a4-on-fill) shadow-[0_0_0_1mm_var(--a4-fill)]">
        <div className="flex min-w-0 items-center gap-4">
          <span className="flex h-[19mm] max-w-[48mm] min-w-[19mm] shrink-0 items-center justify-center rounded-[10px] bg-white p-[2mm]">
            <SheetLogo src={s.logo} className="max-h-[15mm] max-w-[44mm]" />
          </span>
          <div className="min-w-0 text-[11.5px] leading-snug">
            <p className="pb-1 text-[20px] leading-[1.15] font-bold tracking-[-0.01em] break-words">{company.name}</p>
            <p className="break-words">{[company.legalForm, company.address].filter(Boolean).join(", ")}</p>
            <p>
              <SheetSequence parts={[company.phone, company.email]} />
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end text-right">
          <p className="text-[38px] leading-[.95] font-bold tracking-[-0.025em]">{s.title}</p>
          <p className="pt-2 text-[13.5px] font-semibold">{s.number}</p>
          <SheetMark mark={s.mark} className="mt-2" />
        </div>
      </div>

      <div className="-mt-[13mm] flex items-start justify-between gap-10">
        <div className="w-[96mm] rounded-[10px] border border-(--a4-line) bg-white px-5 py-3.5 text-[11.5px]">
          <p className="pb-0.5 text-(--a4-muted)">Client</p>
          <SheetClient client={s.client} nameClassName="pb-0.5 text-[16px] text-(--a4-ink)" />
        </div>
        <SheetLines lines={s.dates} className="flex-1 pt-[15.5mm] text-[12px]" rowClassName="border-b border-(--a4-line) py-1.5 last:border-b-0" valueClassName="font-bold" />
      </div>

      {s.subject && (
        <p className="pt-5 text-[14px] leading-snug font-semibold">
          <span className="font-normal text-(--a4-muted)">{s.subject.label}&nbsp;: </span>
          {s.subject.value}
        </p>
      )}

      <SheetItems
        items={s.items}
        className="mt-3.5 text-[12px]"
        headClassName="border-b-2 border-(--a4-fill) text-(--a4-ink)"
        cellClassName="border-b border-(--a4-line)"
      />

      <div className="closing-block flex items-start justify-between gap-10 pt-4 text-[12px]">
        <div className="min-w-0 flex-1 space-y-3.5 text-[11.5px]">
          <SheetWords inWords={s.inWords} />
          <SheetBank bank={s.bank} className="rounded-[10px] bg-(--a4-soft) px-4 py-2.5" />
          <SheetNote notes={s.notes} />
          <SheetSignature />
        </div>
        <div className="w-[80mm] shrink-0">
          <SheetLines lines={s.amounts} rowClassName="py-[3px]" valueClassName="font-semibold" />
          <SheetPair
            line={s.total}
            className="-mr-[14mm] mt-2 rounded-l-[10px] bg-(--a4-fill) py-3 pr-[14mm] pl-4 text-(--a4-on-fill) shadow-[1mm_0_0_var(--a4-fill)]"
            labelClassName="text-[12.5px] font-semibold"
            valueClassName="text-[21px] leading-none font-bold tracking-[-0.01em]"
          />
          <SheetLines lines={s.settled} className="pt-2.5" rowClassName="py-0.5" valueClassName="font-semibold" />
          <SheetPair line={s.remaining} className="mt-1.5 border-t border-(--a4-line) pt-1.5 text-[14px] font-bold text-(--a4-ink)" />
        </div>
      </div>

      <SheetLegal legal={s.legal} className="border-t border-(--a4-line) text-center" />
    </>
  )
}
