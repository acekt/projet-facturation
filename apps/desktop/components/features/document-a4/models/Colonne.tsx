"use client"

import * as React from "react"
import { SheetClient, SheetItems, SheetLegal, SheetLines, SheetLogo, SheetMark, SheetNote, SheetPair, SheetSignature, SheetWords, type SheetModelProps } from "./parts"

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-(--a4-muted)">{title}</p>
      {children}
    </div>
  )
}

/** Qui, quand et où payer dans une colonne teintée ; la page blanche garde le document et ses montants. */
export function Colonne({ sheet: s }: SheetModelProps) {
  const { company } = s
  return (
    <>
      {/* À l'impression, répétée sur chaque page et un peu plus haute qu'elle : l'arrondi laissait un filet blanc en haut et en bas.
          À l'écran, il en laissait un à gauche : l'ombre le couvre. */}
      <div className="absolute inset-y-0 left-0 w-[68mm] border-l-[3.5mm] border-(--a4-fill) bg-(--a4-soft) shadow-[-1mm_0_0_var(--a4-fill)] print:fixed print:-inset-y-[1mm] print:shadow-none" />

      <div className="absolute top-0 left-[3.5mm] w-[64.5mm] space-y-5 pt-[12mm] pr-[5mm] pl-[7mm] text-[11.5px] leading-snug">
        <div>
          <SheetLogo src={s.logo} className="max-h-[20mm] max-w-[48mm]" />
          <p className="pt-3.5 pb-1 text-[17px] leading-[1.2] font-bold break-words text-(--a4-ink)">{company.name}</p>
          {[company.legalForm, company.address, company.phone, company.email].filter(Boolean).map((text, index) => (
            <p key={index} className="break-words">
              {text}
            </p>
          ))}
        </div>
        <Block title="Client">
          <SheetClient client={s.client} nameClassName="pb-0.5 text-[14px]" />
        </Block>
        {s.dates.map(({ label, value }) => (
          <Block key={label} title={label}>
            <p className="text-[14px] font-bold break-words">{value}</p>
          </Block>
        ))}
        {s.bank.length > 0 && (
          <div className="space-y-1.5 border-t border-(--a4-line) pt-4">
            <p className="font-bold text-(--a4-ink)">Règlement par virement</p>
            {s.bank.map(({ label, value }) => (
              <Block key={label} title={label}>
                <p className="text-[11px] font-semibold tracking-[-0.01em] break-words">{value}</p>
              </Block>
            ))}
          </div>
        )}
      </div>

      <div className="ml-[62mm] flex flex-1 flex-col">
        <div className="flex items-start justify-between gap-4">
          <p className="text-[42px] leading-[.95] font-light tracking-[-0.03em] text-(--a4-ink)">{s.title}</p>
          <SheetMark mark={s.mark} className="mt-1.5" />
        </div>
        <p className="pt-2 text-[14px] font-semibold">{s.number}</p>
        {s.subject && (
          <p className="pt-6 text-[13px] leading-snug font-semibold">
            <span className="font-normal text-(--a4-muted)">{s.subject.label}&nbsp;: </span>
            {s.subject.value}
          </p>
        )}

        <SheetItems
          items={s.items}
          widths={["46%", "9%", "22%", "23%"]}
          className="mt-5 text-[11.5px]"
          headClassName="border-y border-(--a4-ink) text-(--a4-ink)"
          cellClassName="border-b border-(--a4-line) py-1.5"
        />

        <div className="closing-block pt-4 text-[12px]">
          <div className="ml-auto w-[78mm]">
            <SheetLines lines={s.amounts} rowClassName="py-[3px]" valueClassName="font-semibold" />
            <SheetPair
              line={s.total}
              className="mt-2 border-t-2 border-(--a4-fill) pt-2.5 text-(--a4-ink)"
              labelClassName="text-[13px] font-semibold"
              valueClassName="text-[23px] leading-none font-bold tracking-[-0.015em]"
            />
            <SheetLines lines={s.settled} className="pt-3" rowClassName="py-0.5" valueClassName="font-semibold" />
            <SheetPair line={s.remaining} className="mt-1.5 border-t border-(--a4-line) pt-1.5 text-[13.5px] font-bold" />
          </div>
          <SheetWords inWords={s.inWords} className="pt-5 text-[11.5px]" />
          <div className="flex items-start justify-between gap-6 pt-3.5 text-[11.5px]">
            <SheetNote notes={s.notes} className="min-w-0 flex-1" />
            <SheetSignature className="ml-auto w-[52mm]" />
          </div>
        </div>

        <SheetLegal legal={s.legal} />
      </div>
    </>
  )
}
