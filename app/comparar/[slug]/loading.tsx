export default function CompareLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Carregando comparativo"
      className="space-y-10"
    >
      <div className="h-4 w-64 animate-pulse rounded bg-slate-200" />

      <div className="mx-auto max-w-2xl space-y-3 text-center">
        <div className="mx-auto h-6 w-48 animate-pulse rounded-full bg-brand-100" />
        <div className="mx-auto h-10 w-5/6 animate-pulse rounded-xl bg-slate-200" />
        <div className="mx-auto h-4 w-2/3 animate-pulse rounded bg-slate-200" />
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {[0, 1].map((i) => (
          <div
            key={i}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div className="aspect-[4/3] w-full animate-pulse rounded-xl bg-slate-100" />
            <div className="mt-4 h-6 w-3/4 animate-pulse rounded bg-slate-200" />
            <div className="mt-2 h-4 w-full animate-pulse rounded bg-slate-100" />
            <div className="mt-5 h-10 w-full animate-pulse rounded-xl bg-slate-200" />
          </div>
        ))}
      </div>

      <div className="h-40 animate-pulse rounded-3xl border border-slate-200 bg-slate-100" />
    </div>
  );
}
