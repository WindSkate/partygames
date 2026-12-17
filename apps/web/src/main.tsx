import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import { PlayerHome } from './pages/PlayerHome.tsx';
import { PlayerRoom } from './pages/PlayerRoom.tsx';
import { TvHome } from './pages/TvHome.tsx';
import { TvRoom } from './pages/TvRoom.tsx';
import './styles.css';

const AdminApp = lazy(() => import('./admin/AdminApp.tsx'));

const root = document.getElementById('root');
if (!root) throw new Error('Root element #root not found');

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<TvHome />} />
        <Route path="/room/:code" element={<TvRoom />} />
        <Route path="/join" element={<PlayerHome />} />
        <Route path="/play/:code" element={<PlayerRoom />} />
        <Route
          path="/admin/*"
          element={
            <Suspense fallback={null}>
              <AdminApp />
            </Suspense>
          }
        />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
