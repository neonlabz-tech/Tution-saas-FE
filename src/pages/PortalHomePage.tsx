import { ArrowRight, BookOpen, GraduationCap, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";

const portals = [
  {
    title: "Admin",
    description: "Manage your institute, students, teachers, and daily operations.",
    to: "/login",
    icon: ShieldCheck,
    label: "Admin portal",
    iconBg: "bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300",
  },
  {
    title: "Teacher",
    description: "Manage your classes, batches, assignments, and notices.",
    to: "/teacher/login",
    icon: GraduationCap,
    label: "Teacher portal",
    iconBg: "bg-purple-50 text-purple-600 dark:bg-purple-500/15 dark:text-purple-300",
  },
  {
    title: "Student",
    description: "Access your classes, learning materials, and payments.",
    to: "/student/login",
    icon: BookOpen,
    label: "Student portal",
    iconBg: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300",
  },
];

export default function PortalHomePage() {
  const { config } = useAuth();
  const instituteName = config?.instituteName?.trim() || "Tuition Management";

  return (
    <main className="flex min-h-dvh flex-col bg-canvas text-ink">
      <div
        className="relative flex min-h-[42dvh] flex-col justify-center overflow-hidden px-4 pb-28 pt-12 text-white sm:min-h-[48dvh] sm:pb-36 sm:pt-16"
        style={{
          background:
            "radial-gradient(ellipse 65% 85% at 50% 48%, #0f56e8 0%, #0733a6 45%, #03144f 85%, #020c36 100%)",
        }}
      >
        <svg
          viewBox="0 0 1440 460"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-35"
        >
          <g fill="none" stroke="rgba(125, 195, 255, 0.38)" strokeWidth="1.2">
            {/* Top-left contour curves */}
            <path d="M -40 170 C 40 120, 70 60, 100 -20" />
            <path d="M -40 205 C 65 145, 95 75, 132 -20" />
            <path d="M -40 240 C 90 170, 125 90, 166 -20" />
            <path d="M -40 275 C 115 195, 155 105, 202 -20" />
            <path d="M -40 310 C 140 220, 185 120, 240 -20" />
            <path d="M -40 345 C 165 245, 215 135, 280 -20" />

            {/* Right / bottom-right sweeping wave curves */}
            <path d="M 860 490 C 1020 350, 1180 310, 1480 110" />
            <path d="M 910 490 C 1060 365, 1215 325, 1480 145" />
            <path d="M 960 490 C 1100 380, 1250 340, 1480 180" />
            <path d="M 1010 490 C 1140 395, 1285 355, 1480 215" />
            <path d="M 1060 490 C 1180 410, 1320 370, 1480 250" />
            <path d="M 1110 490 C 1220 425, 1355 385, 1480 285" />
          </g>
        </svg>
        <header className="relative mx-auto max-w-3xl text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-secondary via-primary to-accent text-white shadow-lg shadow-blue-950/50 ring-1 ring-white/20 sm:mb-4 sm:h-14 sm:w-14">
            <svg
              viewBox="0 0 24 24"
              className="h-7 w-7"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M4 8c3-3 5-3 8 0s5 3 8 0" />
              <path d="M4 15c3-3 5-3 8 0s5 3 8 0" opacity="0.65" />
            </svg>
          </div>
          <p
            title={`Tudy · ${instituteName}`}
            className="mx-auto mb-2 max-w-full truncate px-2 text-[10px] font-bold uppercase tracking-[0.22em] text-sky-200/90 sm:mb-3 sm:text-xs"
          >
            Tudy · {instituteName}
          </p>
          <h1 className="font-heading text-2xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-5xl">
            Welcome to your <span className="text-sky-300">learning hub</span>
          </h1>
          <p className="mx-auto mt-2 max-w-xl text-xs leading-5 text-blue-100/85 sm:mt-4 sm:text-base sm:leading-6">
            Choose your portal to sign in and continue to your dashboard.
          </p>
        </header>
      </div>

      <div className="relative mx-auto -mt-20 flex w-full max-w-7xl flex-1 flex-col justify-between px-4 pb-8 sm:-mt-28 sm:px-8 sm:pb-12">
        <section aria-label="Choose a portal" className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:gap-6 lg:gap-8">
          {portals.map(({ title, description, to, icon: Icon, label, iconBg }) => (
            <article
              key={title}
              className="flex flex-col justify-between rounded-2xl border border-line/80 bg-surface p-5 shadow-pop transition duration-200 hover:-translate-y-1 hover:border-primary/30 hover:shadow-xl sm:min-h-[270px] sm:rounded-3xl sm:p-6 lg:min-h-[290px] lg:p-7"
            >
              <div className="flex items-center gap-3 sm:block">
                <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl sm:mb-5 sm:h-12 sm:w-12 sm:rounded-2xl ${iconBg}`}>
                  <Icon className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="font-heading text-base font-bold sm:text-xl">{title}</h2>
                  <p className="mt-0.5 text-xs leading-5 text-muted sm:mt-2 sm:min-h-12 sm:text-sm sm:leading-6">{description}</p>
                </div>
              </div>
              <Link
                to={to}
                aria-label={`Continue to ${label} login`}
                className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:mt-6 sm:py-3"
              >
                <span>Continue to {title}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </article>
          ))}
        </section>

        <p className="mt-6 text-center text-[10px] text-muted sm:mt-10 sm:text-xs">
          Secure access for every member of your learning community.
        </p>
      </div>
    </main>
  );
}
