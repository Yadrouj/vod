/** Shared invitations use the public website, never the app's entry hostname. */
export function partyInvitePath(roomId: string, inviteToken: string): string {
  return `/watch-together/${encodeURIComponent(roomId)}?${new URLSearchParams({ invite: inviteToken })}`;
}

export function publicPartyInvite(roomId: string, inviteToken: string): string {
  return new URL(partyInvitePath(roomId, inviteToken), 'https://sarvnema.ir').href;
}

/** Opening our own room stays on the current browser/app origin. */
export function localPartyInvite(inviteUrl: string): string {
  const url = new URL(inviteUrl);
  return url.pathname + url.search;
}
