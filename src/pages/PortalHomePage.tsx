import { ArrowRight, BookOpen, GraduationCap, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";

const portals = [
  {
    title: "Admin",
    description: "Manage your institute, students, teachers, and daily operations.",
    to: "/login",
    icon: ShieldCheck,
    label: "Admin portal",
  },
  {
    title: "Teacher",
    description: "Manage your classes, batches, assignments, and notices.",
    to: "/teacher/login",
    icon: GraduationCap,
    label: "Teacher portal",
  },
  {
    title: "Student",
    description: "Access your classes, learning materials, and payments.",
    to: "/student/login",
    icon: BookOpen,
    label: "Student portal",
  },
];

export default function PortalHomePage() {
  return (
    <main className="relative flex h-screen h-dvh items-center justify-center overflow-hidden bg-canvas px-4 py-4 text-ink sm:py-8">
      <div className="pointer-events-none absolute inset-0 bg-mesh opacity-[0.07]" />
      <div className="relative w-full max-w-5xl">
        <header className="mx-auto mb-6 max-w-2xl text-center sm:mb-8">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-secondary via-primary to-accent text-white shadow-lg shadow-primary/25 sm:mb-4 sm:h-14 sm:w-14">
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
          <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.22em] text-brand sm:mb-3 sm:text-xs">
            EduFlow · Tuition Management
          </p>
          <h1 className="font-heading text-2xl font-extrabold tracking-tight sm:text-4xl lg:text-5xl">
            Welcome to your learning hub
          </h1>
          <p className="mx-auto mt-2 max-w-xl text-xs leading-5 text-muted sm:mt-4 sm:text-base sm:leading-6">
            Choose your portal to sign in and continue to your dashboard.
          </p>
        </header>

        <section aria-label="Choose a portal" className="grid grid-cols-3 gap-2 sm:gap-4">
          {portals.map(({ title, description, to, icon: Icon, label }) => (
            <article
              key={title}
              className="flex flex-col rounded-2xl border border-line bg-surface p-3 shadow-pop transition duration-200 hover:-translate-y-1 hover:border-primary/30 hover:shadow-xl sm:rounded-3xl sm:p-6 lg:p-7"
            >
              <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-brand sm:mb-5 sm:h-12 sm:w-12 sm:rounded-2xl">
                <Icon className="h-6 w-6" aria-hidden="true" />
              </div>
              <h2 className="font-heading text-sm font-bold sm:text-xl">{title}</h2>
              <p className="mt-2 hidden min-h-12 flex-1 text-sm leading-6 text-muted sm:block">{description}</p>
              <Link
                to={to}
                aria-label={`Continue to ${label} login`}
                className="mt-4 inline-flex min-h-10 items-center justify-center gap-1 rounded-lg bg-primary px-2 py-2 text-xs font-semibold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:mt-6 sm:min-h-11 sm:gap-2 sm:rounded-xl sm:px-4 sm:py-3 sm:text-sm"
              >
                <span className="sm:hidden">Sign in</span>
                <span className="hidden sm:inline">Continue to {title}</span>
                <ArrowRight className="hidden h-4 w-4 sm:block" aria-hidden="true" />
              </Link>
            </article>
          ))}
        </section>

        <p className="mt-4 text-center text-[10px] text-muted sm:mt-8 sm:text-xs">
          Secure access for every member of your learning community.
        </p>
      </div>
    </main>
  );
}
