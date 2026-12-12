import { openExternalUrl } from '@/services/external-navigation';

const DEFAULT_QUANTDINGER_URL = 'http://127.0.0.1:8888';

/**
 * Local QuantDinger desktop service. The URL is a Vite build-time setting so
 * operators can change the port without exposing credentials to the browser.
 */
export function getQuantDingerUrl(): string {
  const configured = import.meta.env.VITE_QUANTDINGER_URL?.trim();
  return configured || DEFAULT_QUANTDINGER_URL;
}

export function createQuantDingerButton(): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'live-news-settings-btn panel-watchlist-btn';
  button.title = 'Open QuantDinger quantitative research';
  button.setAttribute('aria-label', 'Open QuantDinger quantitative research');
  button.textContent = 'QuantDinger';
  button.addEventListener('click', () => {
    // Keep the World Monitor dashboard open if the browser blocks a new tab.
    void openExternalUrl(getQuantDingerUrl(), undefined, { sameTabFallback: false });
  });
  return button;
}
