export default function Loading() {
  return (
    <div className="mx-auto max-w-[1600px] animate-pulse px-4 pb-20 pt-4 sm:px-6 lg:px-8">
      <div className="mb-12 h-[52vh] min-h-[320px] rounded-2xl bg-card/70" />
      <div className="space-y-10">
        {[0, 1, 2].map((row) => (
          <div key={row} className="space-y-3">
            <div className="h-5 w-48 rounded-md bg-card/70" />
            <div className="flex gap-4">
              {[0, 1, 2, 3, 4].map((card) => (
                <div key={card} className="aspect-[2/3] w-40 shrink-0 rounded-xl bg-card/70" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
