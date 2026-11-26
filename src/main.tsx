import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { Auth0BridgeProvider } from './context/Auth0BridgeContext.tsx';
import './index.css';

const root = createRoot(document.getElementById('root')!);

root.render(
  <Auth0BridgeProvider>
    <App />
  </Auth0BridgeProvider>
);
