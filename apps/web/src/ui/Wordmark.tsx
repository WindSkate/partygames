import { Potato } from './Potato.tsx';

export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <div className={`flex items-center gap-[0.35em] font-display font-bold ${className}`}>
      <Potato className="h-[1.1em] w-auto" />
      <span>freepotato</span>
    </div>
  );
}
