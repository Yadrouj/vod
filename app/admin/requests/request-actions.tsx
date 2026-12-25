"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { statuses } from "@/lib/media-requests";
import styles from "./requests.module.css";

type Status = (typeof statuses)[number];

export function RequestActions({ id, status, fa }: { id: string; status: Status; fa: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);
  function move(next: Status) {
    setError(false);
    start(async () => {
      try {
        const response = await fetch("/api/admin/media-requests", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, status: next }),
        });
        if (response.status === 401) router.refresh();
        if (!response.ok) throw new Error();
        router.refresh();
      } catch { setError(true); }
    });
  }
  return (
    <div className={styles.actions} aria-busy={pending}>
      {status !== "resolved" && <button disabled={pending} onClick={() => move("resolved")}>{fa ? "انجام شد" : "Resolve"}</button>}
      {status === "new" && <button disabled={pending} onClick={() => move("reviewed")}>{fa ? "بررسی شد" : "Mark reviewed"}</button>}
      {status !== "new" && <button disabled={pending} onClick={() => move("new")}>{fa ? "بازگشایی" : "Reopen"}</button>}
      {error && <span role="alert">{fa ? "ذخیره نشد. دوباره تلاش کنید." : "Could not save. Please retry."}</span>}
    </div>
  );
}
