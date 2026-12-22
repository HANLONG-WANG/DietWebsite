"use client";
import { useRef, useState } from "react";
import { FileArchive } from "lucide-react";
import { toast } from "sonner";
import type { AnalysisSnapshot } from "@/lib/types";
import { today } from "@/lib/model";
import { Button, download } from "@/components/ui-kit/primitives";

/** Packs all records into a ZIP for analysis. Shown in the settings page and in a dialog from the journal. */
export function AnalysisExport({ getAnalysis }: { getAnalysis: () => Promise<AnalysisSnapshot> }) {
  const [includeImages, setIncludeImages] = useState(false);
  const [progress, setProgress] = useState("");
  const controller = useRef<AbortController | null>(null);
  async function exportZip() {
    const job = new AbortController();
    controller.current = job;
    setProgress("正在同步记录…");
    try {
      const [snapshot, { analysisArchive }] = await Promise.all([
        getAnalysis(), import("@/lib/client/analysis-export"),
      ]);
      job.signal.throwIfAborted();
      setProgress("正在打包…");
      const archive = await analysisArchive(snapshot, includeImages ? {
        signal: job.signal,
        progress: (current, total) => setProgress(`正在打包图片 ${current} / ${total}`),
      } : undefined);
      download(archive, `朝夕食记-分析数据-${today()}.zip`);
    } catch (error) {
      if (!job.signal.aborted)
        toast.error(error instanceof Error ? error.message : "分析包导出失败");
    } finally {
      controller.current = null;
      setProgress("");
    }
  }
  return (
    <>
      <h2>导出分析数据</h2>
      <p>
        将全部称重、饮食明细、食材与储备、骑行原文与训练指标、每日收支和历史报告打包。下载后可交给 AI 分析，建议先读包内的 README.md。
      </p>
      <p>包含个人资料、备注和路线信息，请仅与信任的对象分享。</p>
      <label className="checkbox">
        <input
          type="checkbox"
          checked={includeImages}
          disabled={!!progress}
          onChange={e => setIncludeImages(e.target.checked)}
        />
        附带食品照片和骑行截图（文件较大，可能含位置信息）
      </label>
      <div className="chips">
        <Button primary onClick={exportZip} disabled={!!progress}>
          <FileArchive size={16} />
          <span aria-live="polite">{progress || "导出分析包（ZIP）"}</span>
        </Button>
        {progress && <Button onClick={() => controller.current?.abort()}>取消</Button>}
      </div>
    </>
  );
}
