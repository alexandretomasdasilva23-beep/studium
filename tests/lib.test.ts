import { describe, expect, it } from "vitest";
import { newSchedule, schedule, MIN_EASE } from "@/lib/srs";
import { expand } from "@/lib/recurrence";
import { parseLocal, wallToUtc, utcToWall } from "@/lib/tz";
import { renderMarkdown } from "@/lib/markdown";
import { parseCsv, exportCsv } from "@/server/services/study";
import { hashPassword, verifyPassword, validatePassword } from "@/server/auth/password";

const T0 = new Date("2026-03-01T10:00:00Z");

describe("repetição espaçada", () => {
  it("cartão novo: bom → 1d, 3d, depois multiplica pela facilidade", () => {
    let s = newSchedule(T0);
    s = schedule(s, 3, T0); expect(s.intervalDays).toBe(1);
    s = schedule(s, 3, T0); expect(s.intervalDays).toBe(3);
    s = schedule(s, 3, T0); expect(s.intervalDays).toBe(8); // 3 × 2.5 = 7.5 → 8
    expect(s.reps).toBe(3);
  });
  it("falha: reinicia, conta lapso, repete em 10 min e baixa a facilidade sem passar do mínimo", () => {
    let s = schedule(schedule(newSchedule(T0), 3, T0), 3, T0);
    s = schedule(s, 1, T0);
    expect(s.reps).toBe(0); expect(s.lapses).toBe(1); expect(s.intervalDays).toBe(0);
    expect(s.dueAt.getTime() - T0.getTime()).toBe(10 * 60_000);
    for (let i = 0; i < 20; i++) s = schedule(s, 1, T0);
    expect(s.ease).toBe(MIN_EASE);
  });
  it("fácil cresce mais depressa que bom; difícil mais devagar", () => {
    const base = schedule(schedule(newSchedule(T0), 3, T0), 3, T0);
    expect(schedule(base, 4, T0).intervalDays).toBeGreaterThan(schedule(base, 3, T0).intervalDays);
    expect(schedule(base, 2, T0).intervalDays).toBeLessThan(schedule(base, 3, T0).intervalDays);
  });
});

describe("fusos horários e recorrência", () => {
  it("converte hora de parede em Lisboa (inverno UTC+0, verão UTC+1)", () => {
    expect(wallToUtc(2026, 1, 15, 9, 0, "Europe/Lisbon").toISOString()).toBe("2026-01-15T09:00:00.000Z");
    expect(wallToUtc(2026, 7, 15, 9, 0, "Europe/Lisbon").toISOString()).toBe("2026-07-15T08:00:00.000Z");
    expect(utcToWall(new Date("2026-07-15T08:00:00Z"), "Europe/Lisbon")).toMatchObject({ h: 9, mi: 0 });
  });
  it("rejeita datas inexistentes", () => {
    expect(parseLocal("2026-02-30", "10:00", "Europe/Lisbon")).toBeNull();
    expect(parseLocal("2026-13-01", "10:00", "Europe/Lisbon")).toBeNull();
  });
  it("semanal mantém 09:00 locais através da mudança de hora (março 2026)", () => {
    const start = parseLocal("2026-03-20", "09:00", "Europe/Lisbon")!; // sexta, UTC+0
    const ev = { id: "e", startsAt: start, endsAt: new Date(start.getTime() + 3600_000), timezone: "Europe/Lisbon", recurWeekly: true, recurUntil: "2026-04-17", exceptions: ["2026-04-03"], cancelledAt: null };
    const occ = expand(ev, new Date("2026-03-01T00:00:00Z"), new Date("2026-05-01T00:00:00Z"));
    expect(occ.map((o) => o.dateKey)).toEqual(["2026-03-20", "2026-03-27", "2026-04-10", "2026-04-17"]); // 03-29 é a mudança; 04-03 excecionada
    expect(occ[0]!.startsAt.toISOString()).toBe("2026-03-20T09:00:00.000Z");
    expect(occ[1]!.startsAt.toISOString()).toBe("2026-03-27T09:00:00.000Z");
    expect(occ[2]!.startsAt.toISOString()).toBe("2026-04-10T08:00:00.000Z"); // depois da mudança: UTC+1
  });
  it("evento cancelado não gera ocorrências", () => {
    const s = new Date("2026-03-01T10:00:00Z");
    expect(expand({ id: "x", startsAt: s, endsAt: s, timezone: "UTC", recurWeekly: false, recurUntil: null, exceptions: [], cancelledAt: new Date() }, new Date(0), new Date("2030-01-01"))).toEqual([]);
  });
});

describe("markdown seguro", () => {
  it("escapa HTML e scripts", () => {
    const html = renderMarkdown('<script>alert(1)</script> <img src=x onerror=alert(1)>');
    expect(html).not.toContain("<script"); expect(html).not.toContain("<img"); expect(html).toContain("&lt;script&gt;");
  });
  it("bloqueia javascript: nos links e aceita https", () => {
    expect(renderMarkdown("[x](javascript:alert(1))")).not.toContain("<a ");
    expect(renderMarkdown("[ok](https://exemplo.pt)")).toContain('<a href="https://exemplo.pt" rel="noopener noreferrer nofollow"');
  });
  it("não permite sair de atributos com aspas", () => {
    expect(renderMarkdown('[x](https://a.pt/"onmouseover="alert(1))')).not.toMatch(/onmouseover="/);
  });
  it("suporta destaque, listas, checklists e código", () => {
    const h = renderMarkdown("# T\n==importante== e **forte**\n\n- [x] feito\n- [ ] falta\n\n```\n<b>\n```");
    expect(h).toContain("<mark>importante</mark>"); expect(h).toContain("<strong>forte</strong>"); expect(h).toContain("checked"); expect(h).toContain("&lt;b&gt;");
  });
});

describe("CSV", () => {
  it("lê aspas, vírgulas e quebras de linha; exporta de volta", () => {
    const rows = parseCsv('frente,verso\n"a, b","linha1\nlinha2"\nx;y\n');
    expect(rows).toEqual([["frente", "verso"], ["a, b", "linha1\nlinha2"], ["x", "y"]]);
    expect(exportCsv([{ front: 'diz "olá"', back: "b" }])).toBe('frente,verso\n"diz ""olá""","b"');
  });
});

describe("palavras-passe", () => {
  it("hash verificável e não reversível; políticas mínimas", async () => {
    const h = await hashPassword("uma-palavra-passe-longa");
    expect(h).not.toContain("uma-palavra"); expect(await verifyPassword("uma-palavra-passe-longa", h)).toBe(true); expect(await verifyPassword("outra", h)).toBe(false);
    expect(validatePassword("curta")).toBe("password_short"); expect(validatePassword("password1")).toBe("password_short"); expect(validatePassword("palavrapasse")).toBe("password_common");
  });
});

import { planExam } from "@/lib/planner";
describe("planeador de exame", () => {
  it("soma exata, véspera leve, dias de descanso a zero", () => {
    const r = planExam({ today: new Date("2026-03-01T10:00:00Z"), examDate: new Date("2026-03-08T09:00:00Z"), totalMinutes: 600, restWeekdays: [0] });
    expect(r.days).toHaveLength(7);
    expect(r.days.reduce((s, d) => s + d.minutes, 0)).toBe(600);
    expect(r.days.filter((d) => d.kind === "rest").every((d) => d.minutes === 0)).toBe(true);
    expect(r.days.at(-1)!.kind).toBe("light");
    expect(r.feasible).toBe(true);
  });
  it("exame hoje/passado sem dias; plano irrealista é sinalizado", () => {
    expect(planExam({ today: new Date("2026-03-08T10:00:00Z"), examDate: new Date("2026-03-08T12:00:00Z"), totalMinutes: 60 }).days).toHaveLength(0);
    expect(planExam({ today: new Date("2026-03-01T10:00:00Z"), examDate: new Date("2026-03-03T09:00:00Z"), totalMinutes: 60 * 20 }).feasible).toBe(false);
  });
});

import { splitSlides } from "@/lib/slides";
describe("diapositivos", () => {
  it("separa por --- e respeita blocos de código", () => {
    expect(splitSlides("# A\n\ntexto\n---\n# B\n---\n\n---\n# C")).toEqual(["# A\n\ntexto", "# B", "# C"]);
    expect(splitSlides("```\n---\n```\n---\nfim")).toEqual(["```\n---\n```", "fim"]);
    expect(splitSlides("   ")).toEqual([]);
  });
});
