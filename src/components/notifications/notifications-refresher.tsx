"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";

const INTERVAL_MS = 60_000;

/*
 * Mantiene al día el contador de avisos (F-NOT-1, ARCHITECTURE §4), que se lee
 * en el layout del técnico:
 * - el layout no se vuelve a renderizar en la navegación en cliente, así que al
 *   cambiar de ruta se pide un router.refresh();
 * - cada 60 s mientras la pestaña está visible; al volver a ella, si ya pasó
 *   ese tiempo, se refresca en el momento.
 * Sin Realtime ni servicios externos. No pinta nada.
 */
export function NotificationsRefresher() {
  const router = useRouter();
  const pathname = usePathname();
  const lastRefresh = useRef(0);
  const firstPath = useRef(pathname);

  useEffect(() => {
    if (pathname === firstPath.current) return;
    firstPath.current = pathname;
    lastRefresh.current = Date.now();
    router.refresh();
  }, [pathname, router]);

  useEffect(() => {
    lastRefresh.current = Date.now();
    let timer: ReturnType<typeof setInterval> | null = null;

    function tick() {
      lastRefresh.current = Date.now();
      router.refresh();
    }
    function start() {
      if (timer === null) timer = setInterval(tick, INTERVAL_MS);
    }
    function stop() {
      if (timer !== null) clearInterval(timer);
      timer = null;
    }
    function onVisibility() {
      if (document.visibilityState === "visible") {
        if (Date.now() - lastRefresh.current >= INTERVAL_MS) tick();
        start();
      } else {
        stop();
      }
    }

    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [router]);

  return null;
}
