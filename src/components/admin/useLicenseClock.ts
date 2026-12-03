import { useEffect, useMemo, useState } from "react";
import { serverOffset, type Licenca } from "@/lib/license";

/** Anchor server time once per response, never once per countdown render. */
export function useLicenseClock(license: Licenca | null | undefined) {
  const serverNow = license?.server_now;
  const offset = useMemo(() => serverOffset(serverNow ? { server_now: serverNow } : null), [serverNow]);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = window.setInterval(update, 1000);
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return now + offset;
}