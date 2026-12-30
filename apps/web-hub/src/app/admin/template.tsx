/** Un simple fondu à chaque page : un décalage fausserait la mesure de la photo d'accueil. */
export default function AdminTemplate({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-0 flex-1 animate-in flex-col duration-150 fade-in-0">{children}</div>;
}
