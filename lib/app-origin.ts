export const APP_WEB_ORIGIN = 'https://sarvnema.zambeel.ir';

/** Preserve explicit operator policies, adding only our exact app alias when
 * the primary SarvNema origin is already trusted. Never allow *.zambeel.ir. */
export function appSocketOrigins(configured: string) {
  const origins=configured.split(',').map(value=>value.trim()).filter(Boolean);
  return origins.includes('https://sarvnema.ir') ? [...new Set([...origins,APP_WEB_ORIGIN])] : origins;
}
