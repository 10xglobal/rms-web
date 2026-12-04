"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { errorMessage, saveFile, type DownloadedFile } from "@/lib/api";
import { toast } from "@/lib/toast";

/** Icon button that fetches a file from the API and saves it. Sits at the end of a list row. */
export function DownloadButton({
  load,
  label,
  className,
}: {
  load: () => Promise<DownloadedFile>;
  /** Names the file for screen readers, for example "Download lease agreement". */
  label: string;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    try {
      saveFile(await load());
    } catch (error) {
      toast.error("Could not download", errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      aria-label={label}
      title={label}
      className={className}
      disabled={busy}
      onClick={() => void run()}
    >
      {busy ? <Loader2 className="animate-spin" /> : <Download />}
    </Button>
  );
}
