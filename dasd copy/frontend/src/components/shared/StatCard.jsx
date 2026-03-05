export const StatCard = ({ title, value, subtitle, accent = "indigo", testId }) => {
  const accentMap = {
    indigo: "text-indigo-300",
    emerald: "text-emerald-300",
    amber: "text-amber-300",
    rose: "text-rose-300",
    sky: "text-sky-300",
  };

  return (
    <article
      data-testid={testId}
      className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5 transition-all duration-300 hover:-translate-y-1 hover:border-zinc-700"
    >
      <p className="text-xs uppercase tracking-widest text-zinc-500" data-testid={`${testId}-title`}>
        {title}
      </p>
      <p
        className={`mt-3 text-3xl font-bold ${accentMap[accent] || "text-zinc-200"}`}
        data-testid={`${testId}-value`}
      >
        {value}
      </p>
      <p className="mt-2 text-sm text-zinc-400" data-testid={`${testId}-subtitle`}>
        {subtitle}
      </p>
    </article>
  );
};
