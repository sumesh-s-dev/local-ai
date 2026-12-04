import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './index.css';

if (import.meta.env.DEV) {
  import('./devScreenshotHarness.js').then((m) => m.maybeRunScreenshotHarness());
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);