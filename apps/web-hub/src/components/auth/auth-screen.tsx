import type { ComponentType, ReactNode } from "react";
import { CircleAlert, ShieldCheck } from "lucide-react";
import { AuthScene } from "@workspace/ui/components/auth-scene";
import { BrandLogo } from "@workspace/ui/components/brand-logo";
import { DetailsNote } from "@workspace/ui/components/details";
import { Illustration } from "@workspace/ui/components/illustration";
import { ThemeToggle } from "@/components/theme-toggle";

/** Cadre commun de la connexion et du double facteur (ADR-0109) : la scène du poste, avec la console à la place du produit. */
export function AuthScreen({ title, description, children, footer }: {
  title: string;
  description: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <AuthScene
      aside={
        <>
          <BrandLogo suffix="Hub" className="gap-3.5 text-4xl [&>span:last-child]:rounded-md [&>span:last-child]:px-2.5 [&>span:last-child]:text-base" markClassName="size-11.5" seal="#14308f" />
          <p className="mt-[clamp(20px,7.2vh,66px)] max-w-[9.6em] text-[clamp(36px,4.5vw,62px)] leading-[1.02] font-bold tracking-[-0.04em] text-balance">
            Entreprises, licences et&nbsp;postes
          </p>
          <p className="mt-5 max-w-[19em] text-xl leading-snug text-balance text-[#dce6ff]">La console d&apos;administration de Facturier.</p>
          <p className="mt-auto flex max-w-85 items-center gap-3.5 text-sm text-[#dce6ff]">
            <span aria-hidden="true" className="glass inline-flex size-11 shrink-0 items-center justify-center rounded-xl">
              <ShieldCheck className="size-5.5" />
            </span>
            <span className="text-balance">Chaque connexion demande un code temporaire, chaque action est inscrite au journal.</span>
          </p>
        </>
      }
      illustration={
        <Illustration
          name="bouclier"
          className="absolute right-131.5 bottom-8.5 hidden h-auto w-[clamp(--spacing(57.5),21vw,--spacing(93))] animate-in drop-shadow-[0_40px_34px_rgba(2,8,36,.55)] duration-900 ease-out fade-in-0 slide-in-from-bottom-9 motion-reduce:animate-none min-[59.5rem]:block [@media(max-height:649px)]:hidden"
        />
      }
    >
      <div className="flex min-h-full flex-col px-[clamp(18px,3.8vw,54px)] pt-5 pb-6 [--champ:56px] [@media(max-height:649px)]:pt-4 [@media(max-height:649px)]:pb-4 [@media(max-height:649px)]:[--champ:48px]">
        <div className="flex min-h-10 items-center gap-3">
          <BrandLogo suffix="Hub" seal="var(--card)" className="min-[59.5rem]:hidden [&>span:last-child]:bg-primary [&>span:last-child]:text-white" />
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </div>
        <div className="my-auto py-5 [@media(max-height:649px)]:py-3">
          <h1 className="text-4xl leading-[1.1] font-bold tracking-[-0.035em] text-balance [@media(max-height:649px)]:text-3xl">{title}</h1>
          <p className="pt-2 pb-7 text-lg text-pretty text-muted-foreground [@media(max-height:649px)]:pt-1 [@media(max-height:649px)]:pb-4 [@media(max-height:649px)]:text-base">
            {description}
          </p>
          {children}
        </div>
        {footer && <div className="flex flex-col items-center gap-2 text-center text-sm text-pretty text-muted-foreground">{footer}</div>}
      </div>
    </AuthScene>
  );
}

/** Message gardé sous les yeux tant que la personne n'a pas corrigé. */
export function AuthError({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <div id={id} role="alert">
      <DetailsNote icon={CircleAlert} tone="corail">
        {children}
      </DetailsNote>
    </div>
  );
}

export const AUTH_FIELD_CLASS = "h-(--champ) rounded-xl pl-12.5 text-base";
export const AUTH_SUBMIT_CLASS = "h-(--champ) w-full rounded-xl text-lg";

/** Champ avec son icône à gauche. */
export function FieldWithIcon({ icon: Icon, children }: { icon: ComponentType<{ className?: string }>; children: ReactNode }) {
  return (
    <div className="relative">
      {children}
      <Icon className="pointer-events-none absolute top-1/2 left-4 z-10 size-5.25 -translate-y-1/2 text-muted-foreground" />
    </div>
  );
}
