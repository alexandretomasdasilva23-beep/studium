"use client";
import { useEffect, useRef } from "react";
/** Preenche o fuso horário do navegador (IANA) num campo oculto. */
export function TimezoneField({ name = "timezone" }: { name?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.value = Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Lisbon"; }, []);
  return <input ref={ref} type="hidden" name={name} defaultValue="Europe/Lisbon" />;
}
