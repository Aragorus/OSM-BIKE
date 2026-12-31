const aeroKey = 'wow-bike-forever-aero';

export function readAero() {
  try {
    const value = Number(localStorage.getItem(aeroKey));
    if (Number.isFinite(value)) return Math.max(0, Math.min(150, value));
  } catch {}
  return 0;
}

export function saveAero(value) {
  try { localStorage.setItem(aeroKey, String(value)); } catch {}
}
