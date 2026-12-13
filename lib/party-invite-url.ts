import { sharingOrigin } from './app-origin';

export function partyInvitePath(roomId: string, inviteToken: string): string {
  return `/watch-together/${encodeURIComponent(roomId)}?${new URLSearchParams({ invite: inviteToken })}`;
}

export function publicPartyInvite(roomId: string, inviteToken: string): string {
  const origin = sharingOrigin(typeof window === 'undefined' ? undefined : window.location.origin);
  return new URL(partyInvitePath(roomId, inviteToken), origin).href;
}

/** Opening our own room stays on the current browser/app origin. */
export function localPartyInvite(inviteUrl: string): string {
  const url = new URL(inviteUrl);
  return url.pathname + url.search;
}
