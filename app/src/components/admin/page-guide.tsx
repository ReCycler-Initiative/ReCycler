import { cn } from "@/lib/utils";

type PageGuideStep = {
  title: string;
  description: string;
};

type PageGuideProps = {
  title: string;
  description: string;
  steps: PageGuideStep[];
  className?: string;
};

export function PageGuide({ title, description, steps, className }: PageGuideProps) {
  return (
    <section
      className={cn(
        "admin-home-panel rounded-2xl border border-slate-200 bg-white/90 p-5 shadow-sm md:p-6",
        className
      )}
    >
      <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
      <p className="mt-1 text-sm leading-6 text-slate-600">{description}</p>
      <ol className="mt-5 grid gap-4 md:grid-cols-3">
        {steps.map((step, index) => (
          <li
            key={step.title}
            className="admin-home-step flex gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-sm font-semibold text-white">
              {index + 1}
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">{step.title}</h3>
              <p className="mt-1 text-sm leading-6 text-slate-600">{step.description}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
