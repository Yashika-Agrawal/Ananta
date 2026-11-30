import React, { useEffect, useState } from 'react';
import { WebGLErrorBoundary } from './components/common/WebGLErrorBoundary';
import { SagaraYatra } from './components/cinematic/SagaraYatra';

export const App: React.FC = () => {
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    return (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setReducedMotion(event.matches);
    mediaQuery.addEventListener('change', onChange);
    return () => mediaQuery.removeEventListener('change', onChange);
  }, []);

  return (
    <div className={reducedMotion ? 'motion-reduce' : ''}>
      <WebGLErrorBoundary>
        <SagaraYatra
          reducedMotion={reducedMotion}
          onToggleReducedMotion={() => setReducedMotion((prev) => !prev)}
        />
      </WebGLErrorBoundary>
    </div>
  );
};

export default App;
