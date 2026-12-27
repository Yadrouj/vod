"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const client = () => true;
const server = () => false;

/** A streamed control must not invite a click until React has attached its handlers. */
export function useHydrated() {
  return useSyncExternalStore(subscribe, client, server);
}
