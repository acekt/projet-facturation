"use client"

import * as React from "react"
import { SheetBank, SheetClient, SheetItems, SheetLegal, SheetLines, SheetLogo, SheetMark, SheetNote, SheetPair, SheetSignature, SheetWords, type SheetModelProps } from "./parts"

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="pb-1 text-(--a4-muted)">{title}</p>
      {children}
    </div>
  )
}

/** Du blanc, des filets et un seul grand titre : aucun aplat à imprimer. */
export function Epure({ sheet: s }: SheetModelProps) {
  const { company } = s
  return (
    <>
      <div className="flex items-start justify-between gap-8">
        <div className="min-w-0">
          <p className="text-[52px] leading-[.9] font-light tracking-[-0.035em] text-(--a4-ink)">{s.title}</p>
          <p className="pt-3 text-[15px]">{s.number}</p>
          <SheetMark mark={s.mark} className="mt-2.5" />
        </div>
        <SheetLogo src={s.logo} className="max-h-[20mm] max-w-[60mm]" />
      </div>

      <div className="mt-[9mm] grid grid-cols-[1fr_1fr_46mm] gap-7 border-t border-(--a4-ink) pt-3 text-[11.5px] leading-snug">
        <Block title="De">
          <p className="pb-0.5 text-[14px] leading-snug font-bold break-words">{company.name}</p>
          {[company.legalForm, company.address, company.phone, company.email].filter(Boolean).map((text, index) => (
            <p key={index} className="break-words text-(--a4-muted)">
              {text}
            </p>
          ))}
        </Block>
        <Block title="Pour">
          <SheetClient client={s.client} nameClassName="pb-0.5 text-[14px]" />
        </Block>
        <div className="space-y-2">
          {s.dates.map(({ label, value }) => (
            <div key={label}>
              <p className="text-(--a4-muted)">{label}</p>
              <p className="text-[14px] font-bold break-words">{value}</p>
            </div>
          ))}
        </div>
      </div>

      {s.subject && (
        <p className="pt-5 text-[13px] leading-snug font-bold">
          <span className="font-normal text-(--a4-muted)">{s.subject.label}&nbsp;: </span>
          {s.subject.value}
        </p>
      )}

      <SheetItems
        items={s.items}
        className="mt-4 text-[12px]"
        headClassName="border-b border-(--a4-ink) font-normal text-(--a4-muted)"
        cellClassName="border-b border-[#dde1ea]"
      />

      <div className="closing-block flex items-start justify-between gap-12 pt-4 text-[12px]">
        <div className="min-w-0 flex-1 space-y-3.5 text-[11.5px] leading-snug">
          <SheetWords inWords={s.inWords} />
          <SheetBank bank={s.bank} />
          <SheetNote notes={s.notes} />
          <SheetSignature lineClassName="border-(--a4-ink)" />
        </div>
        <div className="w-[82mm] shrink-0">
          <SheetLines lines={s.amounts} rowClassName="py-[3px]" valueClassName="font-semibold" />
          <SheetPair
            line={s.total}
            className="mt-2.5 border-t-2 border-(--a4-ink) pt-3 text-(--a4-ink)"
            labelClassName="text-[13px] font-semibold"
            valueClassName="text-[26px] leading-none font-light tracking-[-0.02em]"
          />
          <SheetLines lines={s.settled} className="pt-3" rowClassName="py-0.5" valueClassName="font-semibold" />
          <SheetPair line={s.remaining} className="mt-1.5 border-t border-[#dde1ea] pt-1.5 text-[14px] font-bold" />
        </div>
      </div>

      <SheetLegal legal={s.legal} />
    </>
  )
}
