'use client';

import React from 'react';
import { DownloadIcon } from 'lucide-react';

interface DownloadReportButtonProps {
  reportText: string;
  fileName?: string;
}

export function DownloadReportButton({
  reportText,
  fileName = 'research_report.md',
}: DownloadReportButtonProps) {
  const handleDownload = () => {
    const blob = new Blob([reportText], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  };

  return (
    <button
      type="button"
      onClick={handleDownload}
      className="
        group
        relative
        flex
        items-center
        justify-center
        gap-2
        px-4
        py-2
        bg-background/50
        hover:bg-muted/30
        border-[0.5px]
        border-border/40
        hover:border-border/60
        rounded-lg
        text-sm
        font-medium
        text-muted-foreground
        hover:text-foreground
        shadow-[0_1px_3px_0_rgb(0,0,0,0.02)]
        hover:shadow-[0_2px_4px_0_rgb(0,0,0,0.02)]
        transition-all
        duration-300
        ease-out
        backdrop-blur-[2px]
        hover:translate-y-[-1px]
      "
    >
      <div className="absolute inset-0 bg-gradient-to-br from-transparent via-background/5 to-muted/10 opacity-0 group-hover:opacity-100 transition-opacity duration-300 rounded-lg" />
      <DownloadIcon className="w-4 h-4" />
      <span>Download Markdown (.md)</span>
    </button>
  );
}

export default DownloadReportButton;
