import { useEffect, useState } from 'react';
import { clsx } from 'clsx';

// onDark: sits on a dark/colored header, so the icon and hover stay light in both themes.
export function ThemeToggle({ onDark = false }: { onDark?: boolean }) {
  const [isDark, setIsDark] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const saved = localStorage.getItem('theme');
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const initialDark = saved ? saved === 'dark' : prefersDark;
    setIsDark(initialDark);
    document.documentElement.classList.toggle('dark', initialDark);
  }, []);

  const toggle = () => {
    const newIsDark = !isDark;
    setIsDark(newIsDark);
    localStorage.setItem('theme', newIsDark ? 'dark' : 'light');
    document.documentElement.classList.toggle('dark', newIsDark);
  };

  if (!mounted) {
    return <div className="w-10 h-10" aria-hidden="true" />;
  }

  return (
    <button
      onClick={toggle}
      className={clsx(
        'p-2 rounded-lg transition-colors',
        onDark ? 'hover:bg-white/15' : 'hover:bg-gray-100 dark:hover:bg-gray-800',
        'focus:outline-none focus:ring-2',
        onDark ? 'focus:ring-yellow-400' : 'focus:ring-blue-500'
      )}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      aria-pressed={isDark}
    >
      {isDark ? (
        <svg className={clsx('w-5 h-5', onDark ? 'text-white' : 'text-yellow-500')} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
        </svg>
      ) : (
        <svg className={clsx('w-5 h-5', onDark ? 'text-white' : 'text-gray-600 dark:text-gray-400')} fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
        </svg>
      )}
    </button>
  );
}