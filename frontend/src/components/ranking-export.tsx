"use client";
import { useEffect, useState } from "react";
import { Copy, Download, Share2 } from "lucide-react";
import { Modal } from "@/components/modal";
import { Button } from "@/components/ui";
import { rankingFileName, rankingModules, renderRankingImage, type RankingEntry } from "@/lib/ranking-image";

export type RankingExportTarget = { className: string; courseName?: string; entries: RankingEntry[] };

/** Preview and share a class ranking image (Web Share on phones, download or clipboard elsewhere). */
export function RankingExportModal({ target, onClose }: { target: RankingExportTarget | null; onClose: () => void }) {
  const [image, setImage] = useState<{ blob: Blob; url: string; file: File } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [module, setModule] = useState("");
  const [showDeliveries, setShowDeliveries] = useState(true);
  const modules = target ? rankingModules(target.entries) : [];
  const hasDeliveries = Boolean(target?.entries.some(entry => entry.deliveries));
  // A module chosen for another class falls back to the general ranking.
  const scope = modules.includes(module) ? module : "";

  useEffect(() => {
    if (!target) return;
    let active = true;
    let url = "";
    const date = new Date();
    const fontFamily = typeof document === "undefined" ? undefined : getComputedStyle(document.body).fontFamily || undefined;
    renderRankingImage({ ...target, date, module: scope || undefined, showDeliveries }, fontFamily).then(blob => {
      if (!active) return;
      url = URL.createObjectURL(blob);
      setImage({ blob, url, file: new File([blob], rankingFileName(target.className, date, scope || undefined), { type: "image/png" }) });
    }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "Não foi possível gerar a imagem."); });
    return () => { active = false; if (url) URL.revokeObjectURL(url); setImage(null); setError(""); setNotice(""); };
  }, [target, scope, showDeliveries]);

  const canShare = Boolean(image && typeof navigator !== "undefined" && navigator.canShare?.({ files: [image.file] }));
  const canCopy = typeof window !== "undefined" && "ClipboardItem" in window && Boolean(navigator.clipboard?.write);

  const share = async () => {
    if (!image) return;
    try { await navigator.share({ files: [image.file], title: `Ranking ${target?.className ?? ""}`.trim() }); }
    catch (reason) { if (!(reason instanceof DOMException && reason.name === "AbortError")) setError("Não foi possível compartilhar. Use Baixar imagem."); }
  };
  const download = () => {
    if (!image) return;
    const link = document.createElement("a");
    link.href = image.url; link.download = image.file.name;
    document.body.append(link); link.click(); link.remove();
    setNotice("Imagem baixada.");
  };
  const copy = async () => {
    if (!image) return;
    try { await navigator.clipboard.write([new ClipboardItem({ "image/png": image.blob })]); setNotice("Imagem copiada. Cole no grupo da turma."); }
    catch { setError("Não foi possível copiar. Use Baixar imagem."); }
  };

  return <Modal open={Boolean(target)} title={`Ranking · ${target?.className ?? ""}`} onClose={onClose} className="ranking-export-modal">
    <div className="ranking-export">
      <div className="ranking-export-side">
        {(modules.length > 0 || hasDeliveries) && <div className="ranking-export-options">
          {modules.length > 0 && <label className="field ranking-export-scope">Ranking
            <select className="input" value={scope} onChange={event => setModule(event.target.value)}>
              <option value="">Geral (todos os módulos)</option>
              {modules.map(item => <option key={item} value={item}>Módulo {item.replace(/\D/g, "")}</option>)}
            </select>
          </label>}
          {hasDeliveries && <label className="ranking-export-toggle">
            <input type="checkbox" checked={showDeliveries} onChange={event => setShowDeliveries(event.target.checked)} />
            Mostrar atividades entregues
          </label>}
        </div>}
        <p className="muted ranking-export-help">Só alunos ativos, com primeiro e último nome e a pontuação {scope ? `do módulo ${scope.replace(/\D/g, "")}` : "geral"}.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        {notice && <p className="ranking-export-notice" role="status">{notice}</p>}
        <div className="ranking-export-actions">
          {canShare && <Button type="button" disabled={!image} onClick={() => void share()}><Share2 size={17} aria-hidden="true" /> Compartilhar</Button>}
          <Button type="button" className={canShare ? "button-ghost" : undefined} disabled={!image} onClick={download}><Download size={17} aria-hidden="true" /> Baixar imagem</Button>
          {canCopy && <Button type="button" className="button-ghost" disabled={!image} onClick={() => void copy()}><Copy size={17} aria-hidden="true" /> Copiar</Button>}
        </div>
      </div>
      <div className="ranking-export-stage">
        {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview, nothing to optimize */}
        {image ? <img className="ranking-export-preview" src={image.url} alt={`Ranking da turma ${target?.className ?? ""} com ${target?.entries.length ?? 0} alunos ativos`} /> : !error && <p className="muted" role="status">Gerando imagem…</p>}
      </div>
    </div>
  </Modal>;
}
