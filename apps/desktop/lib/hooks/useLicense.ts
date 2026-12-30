"use client"

import * as React from "react"
import { getLicenseBannerAction } from "@/app/actions/hub.actions"

export type LicenseInfo = NonNullable<Awaited<ReturnType<typeof getLicenseBannerAction>>["data"]>

/** Licence de l'organisation, relue après chaque cycle de synchronisation. Nulle tant qu'elle n'est pas connue. */
export function useLicense(): LicenseInfo | null {
  const [license, setLicense] = React.useState<LicenseInfo | null>(null)

  React.useEffect(() => {
    let current = true
    const refresh = async () => {
      try {
        const res = await getLicenseBannerAction()
        if (current && res.success && res.data) setLicense(res.data)
      } catch {
        // Information indicative : les gardes du serveur font foi.
      }
    }
    void refresh()
    window.addEventListener("facturier:hub-refresh", refresh)
    return () => {
      current = false
      window.removeEventListener("facturier:hub-refresh", refresh)
    }
  }, [])

  return license
}
