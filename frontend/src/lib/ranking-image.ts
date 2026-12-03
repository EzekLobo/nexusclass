/** Ranking of a class's active students, rendered as a shareable PNG (no external dependency). */
export type RankingEntry = { name: string; points: number };
export type RankedEntry = RankingEntry & { position: number; displayName: string };
export type RankingImageInput = { className: string; courseName?: string; entries: RankingEntry[]; date?: Date };

/** First and last name only: readable in a group chat and avoids exposing full names. */
export function shortStudentName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 2) return parts.join(" ") || "Aluno";
  return `${parts[0]} ${parts.at(-1)}`;
}

/** Competition ranking: equal points share a position (1, 2, 2, 4). */
export function rankEntries(entries: readonly RankingEntry[]): RankedEntry[] {
  const sorted = [...entries].sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" }));
  let position = 0;
  return sorted.map((entry, index) => {
    if (index === 0 || entry.points !== sorted[index - 1].points) position = index + 1;
    return { ...entry, position, displayName: shortStudentName(entry.name) };
  });
}

export function rankingFileName(className: string, date = new Date()): string {
  const slug = className.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "turma";
  const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  return `ranking-${slug}-${day}.png`;
}

const WIDTH = 1080;
const PADDING = 72;
const HEADER = 370;
const ROW = 104;
const FOOTER = 120;
const MEDALS = [
  { fill: "#f5c84c", text: "#3b2a00", glow: "rgba(245, 200, 76, .28)" },
  { fill: "#cfd8e6", text: "#1d2633", glow: "rgba(207, 216, 230, .22)" },
  { fill: "#e09a5f", text: "#3a1c05", glow: "rgba(224, 154, 95, .22)" },
];

export function rankingImageHeight(count: number): number {
  return HEADER + Math.max(1, count) * ROW + FOOTER;
}

function fitText(context: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (context.measureText(text).width <= maxWidth) return text;
  let value = text;
  while (value.length > 1 && context.measureText(`${value}…`).width > maxWidth) value = value.slice(0, -1);
  return `${value.trimEnd()}…`;
}

function roundedRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.arcTo(x + width, y, x + width, y + height, radius);
  context.arcTo(x + width, y + height, x, y + height, radius);
  context.arcTo(x, y + height, x, y, radius);
  context.arcTo(x, y, x + width, y, radius);
  context.closePath();
}

/** Draws the ranking into the given canvas, resizing it. */
export function drawRankingImage(canvas: HTMLCanvasElement, input: RankingImageInput, fontFamily = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"): void {
  const ranked = rankEntries(input.entries);
  const height = rankingImageHeight(ranked.length);
  canvas.width = WIDTH;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Seu navegador não permite gerar a imagem.");
  const font = (weight: number, size: number) => `${weight} ${size}px ${fontFamily}`;

  const background = context.createLinearGradient(0, 0, WIDTH, height);
  background.addColorStop(0, "#1a1240");
  background.addColorStop(0.55, "#0b1a36");
  background.addColorStop(1, "#06101f");
  context.fillStyle = background;
  context.fillRect(0, 0, WIDTH, height);
  const glow = context.createRadialGradient(WIDTH - 120, 60, 10, WIDTH - 120, 60, 520);
  glow.addColorStop(0, "rgba(139, 108, 255, .35)");
  glow.addColorStop(1, "rgba(139, 108, 255, 0)");
  context.fillStyle = glow;
  context.fillRect(0, 0, WIDTH, height);

  context.textBaseline = "alphabetic";
  context.fillStyle = "#a99bff";
  context.font = font(700, 30);
  context.fillText("🏆  RANKING DA TURMA", PADDING, 118);
  context.fillStyle = "#ffffff";
  context.font = font(800, 64);
  context.fillText(fitText(context, input.className, WIDTH - PADDING * 2), PADDING, 200);
  context.fillStyle = "#9db4d5";
  context.font = font(500, 32);
  const date = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "long", year: "numeric" }).format(input.date ?? new Date());
  if (input.courseName) context.fillText(fitText(context, input.courseName, WIDTH - PADDING * 2), PADDING, 256);
  context.fillStyle = "#7f93b5";
  context.font = font(500, 28);
  context.fillText(`Atualizado em ${date}`, PADDING, input.courseName ? 302 : 256);

  const points = new Intl.NumberFormat("pt-BR");
  if (!ranked.length) {
    context.fillStyle = "#9db4d5";
    context.font = font(500, 34);
    context.fillText("Nenhum aluno ativo com pontuação.", PADDING, HEADER + 60);
  }
  ranked.forEach((entry, index) => {
    const top = HEADER + index * ROW;
    const medal = entry.position <= 3 ? MEDALS[entry.position - 1] : null;
    roundedRect(context, PADDING, top, WIDTH - PADDING * 2, ROW - 16, 24);
    context.fillStyle = medal ? medal.glow : index % 2 ? "rgba(255, 255, 255, .04)" : "rgba(255, 255, 255, .07)";
    context.fill();
    if (medal) { context.strokeStyle = medal.fill; context.lineWidth = 2; context.stroke(); }

    const centerY = top + (ROW - 16) / 2;
    context.beginPath();
    context.arc(PADDING + 56, centerY, 30, 0, Math.PI * 2);
    context.fillStyle = medal ? medal.fill : "rgba(157, 180, 213, .16)";
    context.fill();
    context.fillStyle = medal ? medal.text : "#d8e4f5";
    context.font = font(800, entry.position >= 100 ? 22 : 28);
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(`${entry.position}º`, PADDING + 56, centerY + 1);

    context.textAlign = "right";
    context.fillStyle = medal ? medal.fill : "#a99bff";
    context.font = font(800, 34);
    const pointsText = `${points.format(entry.points)} pts`;
    context.fillText(pointsText, WIDTH - PADDING - 32, centerY + 1);
    const pointsWidth = context.measureText(pointsText).width;

    context.textAlign = "left";
    context.fillStyle = "#ffffff";
    context.font = font(medal ? 800 : 600, 36);
    context.fillText(fitText(context, entry.displayName, WIDTH - PADDING * 2 - 140 - pointsWidth - 64), PADDING + 112, centerY + 1);
    context.textBaseline = "alphabetic";
  });

  context.textAlign = "center";
  context.fillStyle = "#7f93b5";
  context.font = font(500, 26);
  context.fillText("Continue fazendo as atividades para subir no ranking! 🚀", WIDTH / 2, height - 60);
  context.textAlign = "left";
}

export async function renderRankingImage(input: RankingImageInput, fontFamily?: string): Promise<Blob> {
  const canvas = document.createElement("canvas");
  drawRankingImage(canvas, input, fontFamily);
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Não foi possível gerar a imagem do ranking.")), "image/png"));
}
