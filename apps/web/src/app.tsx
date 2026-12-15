import { useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router';
import { Dashboard } from './dashboard/dashboard';
import { Explorer } from './explorer/explorer';
import { useSessionStore } from './session/session-store';
import { StartScreen } from './start/start-screen';

function DemoRoute() {
  const startDemo = useSessionStore((state) => state.startDemo);
  const leave = useSessionStore((state) => state.leave);
  useEffect(() => {
    startDemo();
    return () => void leave();
  }, [startDemo, leave]);
  return <Dashboard />;
}

/** A real connection needs a click, so a direct visit leads back to the start. */
function LiveRoute() {
  const mode = useSessionStore((state) => state.mode);
  return mode === 'adapter' ? <Dashboard /> : <Navigate to="/" replace />;
}

function StartRoute() {
  const leave = useSessionStore((state) => state.leave);
  useEffect(() => {
    void leave();
  }, [leave]);
  return <StartScreen />;
}

export function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<StartRoute />} />
        <Route path="/demo" element={<DemoRoute />} />
        <Route path="/live" element={<LiveRoute />} />
        <Route path="/debug" element={<Explorer />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}
