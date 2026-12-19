/** Ícones próprios das ferramentas do quadro (traço, 24×24, herdam a cor do texto). */
const P: Record<string, string[]> = {
  select: ["M5 3l14 8-6 2-3 6z"],
  hand: ["M18 11V6a2 2 0 0 0-4 0v5", "M14 10V4a2 2 0 0 0-4 0v6", "M10 10.5V6a2 2 0 0 0-4 0v8", "M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"],
  pen: ["M12 20h9", "M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"],
  highlighter: ["m9 11-6 6v3h9l3-3", "M22 12l-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"],
  eraser: ["m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21", "M22 21H7", "m5 11 9 9"],
  text: ["M4 7V4h16v3", "M9 20h6", "M12 4v16"],
  sticky: ["M15.5 3H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3Z", "M15 3v6h6"],
  shape: ["M8.3 10 12 3.5l3.7 6.5Z", "M3 14h7v7H3z", "M21 17.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Z"],
  connector: ["M5 19 19 5", "M10 5h9v9"],
  frame: ["M22 6H2", "M22 18H2", "M6 2v20", "M18 2v20"],
  sheet: ["M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2Z", "M14 2v6h6", "M8 13h8", "M8 17h8"],
  node: ["M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z", "M7 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z", "M21 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z", "M7 19a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z", "M21 19a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z", "m6.8 6.5 3.7 3.7", "m17.2 6.5-3.7 3.7", "m6.8 17.5 3.7-3.7", "m17.2 17.5-3.7-3.7"],
  comment: ["M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"],
};
export function FullscreenIcon() { return <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M8 3H5a2 2 0 0 0-2 2v3" /><path d="M21 8V5a2 2 0 0 0-2-2h-3" /><path d="M3 16v3a2 2 0 0 0 2 2h3" /><path d="M16 21h3a2 2 0 0 0 2-2v-3" /></svg>; }
export function ToolIcon({ id }: { id: string }) {
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{(P[id] ?? []).map((d, i) => <path key={i} d={d} />)}</svg>;
}
