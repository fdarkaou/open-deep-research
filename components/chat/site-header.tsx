import Link from 'next/link';
import { BrainCircuitIcon, GithubIcon } from 'lucide-react';

export function Header() {
  return (
    <header className="fixed left-0 top-0 z-50 w-full border-b border-border/50 bg-[#f6f6f3]/80 backdrop-blur-[12px]">
      <div className="container flex h-14 items-center justify-between">
        <Link
          href="/"
          className="flex items-center gap-2 text-sm font-semibold tracking-tight text-foreground transition-opacity hover:opacity-80"
        >
          <BrainCircuitIcon className="h-5 w-5 text-primary" />
          <span>Open Deep Research</span>
        </Link>

        <a
          href="https://github.com/fdarkaou/open-deep-research"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
        >
          <GithubIcon className="h-4 w-4" />
          <span className="hidden sm:inline">GitHub</span>
        </a>
      </div>
    </header>
  );
}
