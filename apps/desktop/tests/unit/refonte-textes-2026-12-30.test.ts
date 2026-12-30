/**
 * Refonte visuelle (ADR-0109) : phrases, dates et périodes. Une phrase d'accueil mal accordée ou une date sans année se
 * voit à chaque ouverture de l'application : ces règles se vérifient sans écran.
 */
import { describe, expect, it } from 'vitest'
import { capitalize, countInWords, listInWords, plural } from '@/lib/utils/french'
import { daysBetween, formatDayInWords, formatDayLabel, formatTimestampCompact, formatTimestampRelative, timestampToIsoDay } from '@/lib/utils/date-time'
import { creditNotesHeadline, invoicesHeadline, notificationsHeadline, quotesHeadline, servicesHeadline, stockHeadline } from '@/lib/utils/list-headlines'
import { chartScopes, compareWith, firstNameOf, heroMessage, joinLabels, periodText, splitActivity, toDashboardData, treasuryParts, trendPoints } from '@/lib/utils/dashboard-view'
import { amountAxis, fromFirstActivity, trailingYearBounds } from '@/lib/utils/dashboard-period'
import { followTerm, quickTerm, termLabel } from '@/lib/utils/document-term'

const TODAY = '2026-12-30'
/** Les montants français séparent les milliers par une espace insécable fine. */
const plain = (text: string) => text.replace(/[\u202f\u00a0]/g, ' ')

describe('Accords et nombres en lettres', () => {
  it.each([
    [0, 'f', 'aucune'], [0, 'm', 'aucun'], [1, 'f', 'une'], [1, 'm', 'un'], [4, 'f', 'quatre'], [10, 'm', 'dix'], [11, 'f', '11'], [1200, 'f', '1 200'],
  ] as const)('%i au genre « %s » : %s', (count, gender, expected) => {
    expect(plain(countInWords(count, gender))).toBe(expected)
  })
  it('énumère avec « et » avant le dernier mot', () => {
    expect([listInWords([]), listInWords(['CSS']), listInWords(['CSS', 'TVA']), listInWords(['CSS', 'TPS', 'TVA'])]).toEqual(['', 'CSS', 'CSS et TVA', 'CSS, TPS et TVA'])
    expect([plural(0), plural(1), plural(2), capitalize('écart')]).toEqual(['', '', 's', 'Écart'])
  })
})

describe('Dates écrites comme on les dit', () => {
  it('ajoute l’année seulement quand elle ne va pas de soi', () => {
    expect(formatDayInWords('2026-12-18', TODAY)).toBe('18 déc.')
    expect(formatDayInWords('2027-01-04', TODAY, 'long')).toBe('4 janvier')
    expect(formatDayInWords('2024-01-01', TODAY, 'long')).toBe('1er janvier 2024')
    expect(formatDayInWords('2025-02-03', TODAY)).toBe('3 févr. 2025')
  })
  it('ne rend jamais « Invalid Date »', () => {
    expect([formatDayInWords('', TODAY), formatDayInWords(undefined, TODAY, 'short', ''), formatDayInWords('2026-13-45', TODAY), formatDayInWords('hier', TODAY)]).toEqual(['—', '', '—', '—'])
  })
  it('compte les jours entre deux dates, sans décalage d’heure', () => {
    expect([daysBetween(TODAY, TODAY), daysBetween(TODAY, '2027-01-04'), daysBetween('2026-11-14', TODAY)]).toEqual([0, 5, 46])
    expect([formatDayLabel(TODAY, TODAY), formatDayLabel('2026-12-29', TODAY), formatDayLabel('2026-12-24', TODAY)]).toEqual(["Aujourd'hui", 'Hier', '24 déc.'])
  })
  it('lit les horodatages SQLite en temps universel et les écrit à l’heure de Libreville', () => {
    const now = new Date('2026-12-30T10:00:00Z') // 11:00 à Libreville
    expect(timestampToIsoDay('2026-12-29 23:30:00')).toBe('2026-12-30')
    expect(formatTimestampRelative('2026-12-30 09:58:00', now)).toBe('il y a 2 min')
    expect(formatTimestampRelative('2026-12-29 23:30:00', now)).toBe("aujourd'hui à 00:30")
    expect(formatTimestampRelative('2026-12-29 17:40:00', now)).toBe('hier à 18:40')
    expect(formatTimestampRelative('2026-12-30 10:03:00', now)).toBe("à l'instant") // horloge en avance
    expect(formatTimestampRelative(null, now, 'jamais')).toBe('jamais')
    expect([formatTimestampCompact('2026-12-30 09:58:00', now), formatTimestampCompact('2026-12-29 17:40:00', now), formatTimestampCompact('2025-12-28 08:00:00', now)]).toEqual(['10:58', 'hier', '28/12/2025'])
  })
})

describe('Phrase sous le titre de chaque liste', () => {
  it('Factures : le retard d’abord, puis les échéances à venir', () => {
    expect(invoicesHeadline({ total: 0, overdue: 0, upcoming: 0 }, TODAY)).toBe("Vos factures et leurs règlements s'afficheront ici.")
    expect(invoicesHeadline({ total: 9, overdue: 1, upcoming: 0 }, TODAY)).toBe("Une est en retard, rien d'autre à encaisser.")
    expect(invoicesHeadline({ total: 9, overdue: 4, upcoming: 3, lastDue: '2027-01-15' }, TODAY)).toBe("Quatre sont en retard, trois arrivent à échéance d'ici le 15 janvier.")
    expect(invoicesHeadline({ total: 9, overdue: 0, upcoming: 1, lastDue: '2027-01-01' }, TODAY)).toBe("Aucune n'est en retard, une arrive à échéance d'ici le 1er janvier.")
    expect(invoicesHeadline({ total: 9, overdue: 0, upcoming: 0 }, TODAY)).toBe('Tout est réglé, rien à relancer.')
  })
  it('Devis : ce qui attend une réponse et la première échéance', () => {
    expect(quotesHeadline({ total: 5, pending: 0 }, TODAY)).toBe("Aucun devis n'attend de réponse.")
    expect(quotesHeadline({ total: 5, pending: 1, nextExpiry: TODAY }, TODAY)).toBe("Un devis attend une réponse, il expire aujourd'hui.")
    expect(quotesHeadline({ total: 5, pending: 3, nextExpiry: '2027-01-04' }, TODAY)).toBe('Trois attendent une réponse, le premier expire le 4 janvier.')
    expect(quotesHeadline({ total: 5, pending: 2 }, TODAY)).toBe('Deux attendent une réponse.')
  })
  it('Services et stock : ce qui manque', () => {
    expect(servicesHeadline({ total: 12, articles: 0, toRestock: 0 })).toBe('12 prestations à proposer dans vos devis et factures.')
    expect(servicesHeadline({ total: 13, articles: 1, toRestock: 0 })).toBe('12 prestations et 1 article suivi en stock, rien à réapprovisionner.')
    expect(servicesHeadline({ total: 16, articles: 4, toRestock: 2 })).toBe('12 prestations et 4 articles suivis en stock, dont deux à réapprovisionner.')
    expect(stockHeadline({ total: 1, low: 0, out: 0 })).toBe("Votre article est au-dessus de son seuil d'alerte.")
    expect(stockHeadline({ total: 5, low: 1, out: 1 })).toBe('Un article est en rupture, un a atteint son seuil, les trois autres sont en ordre.')
    expect(stockHeadline({ total: 3, low: 2, out: 0 })).toBe("Deux articles ont atteint leur seuil d'alerte, le dernier est en ordre.")
  })
  it('Notifications et avoirs', () => {
    expect(notificationsHeadline({ total: 0, unread: 0 })).toMatch(/^Rien à signaler/)
    expect(notificationsHeadline({ total: 7, unread: 3 })).toBe('Sept points demandent votre attention, dont trois non lus.')
    expect(notificationsHeadline({ total: 1, unread: 0 })).toBe("Un point demande votre attention, vous l'avez déjà lu.")
    expect(notificationsHeadline({ total: 2, unread: 2 })).toBe('Deux points demandent votre attention.')
    expect(plain(creditNotesHeadline({ total: 4, toRefund: 30000, kept: 12500 }))).toBe('30 000 FCFA à rendre à vos clients, 12 500 FCFA gardés en crédit.')
    expect(creditNotesHeadline({ total: 4, toRefund: 0, kept: 0 })).toBe('Rien à rembourser à vos clients.')
  })
})

describe('Accueil du tableau de bord', () => {
  it('annonce ce qui demande une décision, sinon une bonne nouvelle vérifiable', () => {
    const facts = { invoiceCount: 8, overdueCount: 0, overdueAmount: 0, pendingAmount: 0 }
    expect(heroMessage({ ...facts, overdueCount: 4, overdueAmount: 900 })).toEqual({ sentence: 'Quatre factures ont dépassé leur échéance.', amount: 900, tail: 'à récupérer.' })
    expect(heroMessage({ ...facts, overdueCount: 1, overdueAmount: 900 }).sentence).toBe('Une facture a dépassé son échéance.')
    expect(heroMessage({ ...facts, pendingAmount: 500 })).toEqual({ sentence: 'Aucune facture en retard.', amount: 500, tail: 'à recevoir, dans les délais.' })
    expect(heroMessage(facts)).toEqual({ sentence: 'Toutes vos factures sont réglées.' })
    expect(heroMessage({ ...facts, invoiceCount: 0 }).amount).toBeUndefined()
  })
  it.each([['Awa Démo', 'Awa'], ['DÉMO Awa', 'Awa'], ['Mme Awa Démo', 'Awa'], ['admin@exemple.invalid', 'admin'], ['', '']])('salue « %s » par « %s »', (name, first) => {
    expect(firstNameOf(name)).toBe(first)
  })
  it('compare avec la période précédente seulement quand elle existe', () => {
    expect(compareWith(150, 100, 'en un mois')).toEqual({ direction: 'up', difference: 50, text: 'de plus en un mois' })
    expect(compareWith(100, 150, 'en un mois')).toMatchObject({ direction: 'down', difference: 50 })
    expect(compareWith(100.2, 100, 'en un mois')).toMatchObject({ direction: 'same', text: 'Sans changement' })
    expect([compareWith(100, null, 'en un mois'), compareWith(100, undefined, 'en un mois'), compareWith(100, 50, undefined)]).toEqual([null, null, null])
  })
  it('nomme chaque période, y compris une année entière choisie au calendrier', () => {
    const custom = { start: '2025-01-01', end: '2025-12-31' }
    expect(periodText('month', custom, TODAY).title).toBe('30 derniers jours')
    expect(periodText('year', custom, TODAY).title).toBe('Année 2026')
    expect(periodText('custom', custom, TODAY)).toEqual({ title: 'Exercice 2025', scope: 'en 2025' })
    expect(periodText('custom', { start: '2026-02-01', end: '2026-02-15' }, TODAY).title).toBe('Du 01/02/2026 au 15/02/2026')
    expect(periodText('all', custom, TODAY).than).toBeUndefined()
  })
  it('regroupe la trésorerie par lieu, dans un ordre fixe, sans les comptes à zéro', () => {
    const parts = treasuryParts({ Espèces: 1000, 'Virement Bancaire': 5000, Chèque: 500, 'Airtel Money': 0.2 })
    expect(parts.map((part) => [part.label, part.value])).toEqual([['Banque', 5500], ['Caisse', 1000]])
    expect(joinLabels(['Banque', 'Mobile Money', 'Caisse'])).toBe('Banque, Mobile Money, caisse')
  })
  it('sépare une action de son détail, sans la référence interne du paiement', () => {
    expect(splitActivity('Paiement enregistré : 500 000 FCFA sur FAC-128 (REG-2026-0004)')).toEqual({ title: 'Paiement enregistré', detail: '500 000 FCFA sur FAC-128' })
    expect(splitActivity('Connexion')).toEqual({ title: 'Connexion' })
    // La référence interne d'un brouillon ne dit rien à personne ; un vrai numéro reste écrit.
    expect(splitActivity('Création du brouillon de facture : BRO-1A2B3C4D')).toEqual({ title: 'Création du brouillon de facture' })
    expect(splitActivity('Émission de la facture : FAC-128/ADS/2026')).toEqual({ title: 'Émission de la facture', detail: 'FAC-128/ADS/2026' })
  })
  it('complète une réponse ancienne ou absente : aucun indicateur ne manque', () => {
    const empty = toDashboardData(null)
    expect(empty.quotesPipelineAmount).toEqual({ count: 0, ttc: 0, ht: 0 })
    expect(empty.stockMetrics.lowStockItems).toEqual([])
    expect(toDashboardData({ pendingQuotesCount: 2, pendingQuotesAmount: 700 } as never).quotesPipelineAmount).toEqual({ count: 2, ttc: 700, ht: 0 })
  })
})

describe('Courbes du tableau de bord', () => {
  const month = (date: string, income = 0) => ({ date, label: date, income, expense: 0, revenue: 0, collected: income })
  it('trois mois d’historique suffisent pour montrer la tendance ; sinon la période', () => {
    const cashflowSeries = [month('2026-12-29'), month('2026-12-30')] as never
    const three = [month('2026-10'), month('2026-11'), month('2026-12')] as never
    expect(trendPoints({ trendSeries: three, cashflowSeries })).toBe(three)
    expect(trendPoints({ trendSeries: [month('2026-12')] as never, cashflowSeries })).toBe(cashflowSeries)
    const custom = { start: TODAY, end: TODAY }
    expect(chartScopes({ trendSeries: three, cashflowSeries }, 'month', custom, TODAY).map((scope) => scope.label)).toEqual(['3 derniers mois', '30 derniers jours'])
    expect(chartScopes({ trendSeries: three, cashflowSeries }, 'year', custom, TODAY).map((scope) => scope.label)).toEqual(['Année 2026'])
  })
  it('douze mois : le mois en cours et les onze précédents, même en janvier', () => {
    expect(trailingYearBounds('2026-12-30')).toEqual({ start: '2026-01-01', end: '2026-12-30' })
    expect(trailingYearBounds('2027-01-05')).toEqual({ start: '2026-02-01', end: '2027-01-05' })
  })
  it('une entreprise récente ne commence pas par une ligne de zéros', () => {
    expect(fromFirstActivity([month('a'), month('b', 5), month('c')]).map((point) => point.date)).toEqual(['b', 'c'])
    expect(fromFirstActivity([month('a'), month('b')])).toEqual([])
  })
  it('gradue l’axe avec des valeurs rondes, le sommet restant au-dessus de la courbe', () => {
    for (const highest of [0, 7, 1234, 980_000, 12_300_000]) {
      const { ticks, top } = amountAxis(highest)
      expect(ticks[0]).toBe(0)
      expect(ticks.length).toBeGreaterThanOrEqual(2)
      expect(ticks.length).toBeLessThanOrEqual(6)
      expect(top).toBeGreaterThanOrEqual(highest)
      expect(ticks.every((tick) => tick <= top)).toBe(true)
    }
  })
})

describe('Délais de règlement et de validité', () => {
  it('reconnaît un délai proposé et sait écrire une date choisie au calendrier', () => {
    expect([quickTerm('facture', '2026-12-30', '2027-01-29'), quickTerm('facture', '2026-12-30', '2027-01-20'), quickTerm('devis', '', '')]).toEqual([30, null, null])
    expect(termLabel('facture', '2026-12-30', '2026-12-30')).toBe('À régler à réception')
    expect(termLabel('facture', '2026-12-30', '2027-01-29')).toBe('Échéance : 30 jours')
    expect(termLabel('facture', '2026-12-30', '2027-01-20')).toBe('Échéance : 20/01/2027')
    expect(termLabel('devis', '2026-12-30', '')).toBe('Sans date limite')
    expect(termLabel('devis', '2026-12-30', '2027-01-20')).toBe("Valable jusqu'au 20/01/2027")
  })
  it('« 30 jours » reste « 30 jours » quand la date du document change ; une date choisie ne bouge pas', () => {
    expect(followTerm('facture', '2026-12-30', '2027-01-29', '2027-01-05')).toBe('2027-02-04')
    expect(followTerm('facture', '2026-12-30', '2027-01-20', '2027-01-05')).toBe('2027-01-20')
    expect(followTerm('facture', '2026-12-30', '2027-01-29', '')).toBe('2027-01-29')
  })
})
