import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import { PlayerHome } from './pages/PlayerHome.tsx';
import { TvHome } from './pages/TvHome.tsx';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Root element #root not found');

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<PlayerHome />} />
        <Route path="/tv" element={<TvHome />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
