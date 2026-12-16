export default function App() {
  return (
    <div className="min-h-screen bg-[#FAFAFA] text-neutral-900 flex flex-col">
      <header className="w-full border-b border-neutral-200/80 bg-[#FAFAFA]">
        <div className="max-w-5xl mx-auto px-6 py-5 flex items-center justify-between gap-8">
          <a
            href="/"
            className="font-display text-lg font-bold tracking-tight text-neutral-950 whitespace-nowrap shrink-0"
          >
            Tazdeed
          </a>
        </div>
      </header>

      <main className="flex-1 flex items-center">
        <section className="max-w-5xl w-full mx-auto px-6 py-24">
          <div className="max-w-2xl space-y-6">
            <p className="text-sm font-medium text-neutral-500">
              Project Workspace
            </p>
            <h1 className="font-display text-[clamp(2.5rem,5vw,4rem)] font-bold tracking-tight leading-[1.08] text-neutral-950 text-balance">
              Tazdeed is ready to build.
            </h1>
            <p className="text-base leading-relaxed text-neutral-600 max-w-xl">
              Your repository only contained a README, so a starter React, TypeScript,
              and Tailwind CSS workspace has been initialized and connected to the
              development server. Describe what you would like to create next.
            </p>
          </div>
        </section>
      </main>

      <footer className="w-full border-t border-neutral-200/80">
        <div className="max-w-5xl mx-auto px-6 py-5 text-xs text-neutral-500 flex items-center justify-between">
          <span>Tazdeed</span>
          <span>Vite · React · TypeScript</span>
        </div>
      </footer>
    </div>
  );
}
