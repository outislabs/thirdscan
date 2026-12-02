export function ComingSoon({ title, blurb }: { title: string; blurb: string }) {
  return (
    <section className="grid place-items-center py-24 text-center">
      <div className="max-w-md">
        <p className="mb-3 inline-block rounded-full border border-border px-3 py-1 text-xs text-muted">
          Coming soon
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-muted">{blurb}</p>
      </div>
    </section>
  );
}
