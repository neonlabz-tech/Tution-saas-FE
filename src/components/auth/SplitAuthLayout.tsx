import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

interface SplitAuthLayoutProps {
  portalLabel: string;
  portalIcon?: ReactNode;
  heroGreeting: string;
  heroTitle: string;
  heroSubtitle: string;
  brandName?: string;
  title: string;
  subtitle?: ReactNode;
  wide?: boolean;
  children: ReactNode;
  footer?: ReactNode;
}

export function SplitAuthLayout({
  portalLabel,
  portalIcon,
  heroGreeting,
  heroTitle,
  heroSubtitle,
  brandName = "Tudy",
  title,
  subtitle,
  wide = false,
  children,
  footer,
}: SplitAuthLayoutProps) {
  return (
    <main className="flex min-h-dvh flex-col bg-surface text-ink lg:grid lg:grid-cols-2">
      {/* Hero Panel (top half on mobile, left half on desktop — pure CSS gradient + inline SVG geometry) */}
      <section
        className="relative flex flex-col justify-between overflow-hidden px-5 pb-11 pt-5 text-white lg:px-12 lg:py-12 xl:px-16 xl:py-14"
        style={{
          background:
            "radial-gradient(circle at 22% 20%, #3452f5 0%, #2137d6 48%, #15239e 100%)",
        }}
      >
        <svg
          viewBox="0 0 800 900"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <g fill="none" stroke="rgba(10, 18, 70, 0.28)" strokeWidth="1.5">
            <path d="M -80 280 L 440 80 Q 520 340 240 920" />
            <path d="M -80 410 L 520 175 Q 615 430 330 920" />
            <path d="M -80 540 L 595 275 Q 700 520 420 920" />
            <path d="M -80 670 L 665 385 Q 775 615 510 920" />
          </g>
        </svg>

        <div className="relative z-10 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white ring-1 ring-white/25 backdrop-blur-sm lg:h-12 lg:w-12 lg:rounded-2xl">
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5 lg:h-7 lg:w-7"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
              >
                <path d="M4 8c3-3 5-3 8 0s5 3 8 0" />
                <path d="M4 15c3-3 5-3 8 0s5 3 8 0" opacity="0.65" />
              </svg>
            </div>
            <span className="truncate font-heading text-sm font-extrabold tracking-tight text-white sm:text-base lg:hidden">
              {brandName}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white/95 ring-1 ring-white/20 backdrop-blur-sm sm:px-3 sm:text-xs">
              {portalIcon}
              {portalLabel}
            </span>
            <Link
              to="/"
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white/90 ring-1 ring-white/20 transition hover:bg-white/20 lg:hidden"
            >
              <ArrowLeft className="h-3 w-3" />
              Portals
            </Link>
          </div>
        </div>

        <div className="relative z-10 mt-4 max-w-lg lg:my-auto lg:py-10">
          <h2
            className={`font-heading font-extrabold leading-[1.14] tracking-tight text-white break-words ${
              heroTitle.length > 26
                ? "text-xl sm:text-2xl xl:text-3xl"
                : heroTitle.length > 18
                  ? "text-2xl sm:text-3xl xl:text-4xl"
                  : "text-2xl sm:text-4xl xl:text-5xl"
            }`}
          >
            <span className="block">{heroGreeting}</span>
            <span className="mt-0.5 block lg:mt-1">
              {heroTitle} <span aria-hidden="true">👋</span>
            </span>
          </h2>
          <p className="mt-2 text-xs leading-5 text-blue-100/90 sm:text-sm sm:leading-6 lg:mt-5 lg:text-base lg:leading-7 xl:text-lg">
            {heroSubtitle}
          </p>
        </div>

        <div className="relative z-10 hidden items-center justify-between gap-3 text-xs text-blue-100/75 lg:flex">
          <span className="min-w-0 truncate">{brandName} · Tuition Management System</span>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 font-semibold text-white/90 transition hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All portals
          </Link>
        </div>
      </section>

      {/* Form Panel (bottom white card overlapping hero on mobile, right half on desktop) */}
      <section className="relative z-20 -mt-6 flex flex-1 flex-col justify-center rounded-t-3xl bg-surface px-5 pb-8 pt-6 shadow-[0_-10px_30px_rgba(2,12,54,0.14)] sm:px-10 lg:mt-0 lg:rounded-none lg:px-14 lg:py-10 lg:shadow-none xl:px-20">
        <div className={`mx-auto w-full ${wide ? "max-w-xl" : "max-w-md"}`}>
          <div className="mb-8 hidden items-center justify-between lg:flex">
            <span className="font-heading text-lg font-extrabold tracking-tight text-ink">
              {brandName}
            </span>
          </div>

          <div className="mb-5 lg:mb-7">
            <h1 className="font-heading text-xl font-extrabold tracking-tight text-ink sm:text-2xl lg:text-3xl">
              {title}
            </h1>
            {subtitle && (
              <p className="mt-1.5 text-xs leading-5 text-muted sm:text-sm sm:leading-6 lg:mt-2">{subtitle}</p>
            )}
          </div>

          {children}

          {footer && (
            <div className="mt-6 text-center text-xs text-muted">{footer}</div>
          )}
        </div>
      </section>
    </main>
  );
}
