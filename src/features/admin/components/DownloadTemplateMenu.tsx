import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, FileSpreadsheet, FileText, Table2 } from 'lucide-react';
import { Button, useToast } from '../../../components';
import {
  downloadCsvTemplate,
  downloadExcelTemplate,
  downloadTextTemplate,
} from '../../../lib/questionTemplates';

export const DownloadTemplateMenu: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const toast = useToast();

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const handleExcel = async () => {
    setBusy(true);
    setOpen(false);
    try {
      await downloadExcelTemplate();
      toast.success('Excel template downloaded');
    } catch {
      toast.error('Could not create the Excel template. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleCsv = () => {
    setOpen(false);
    downloadCsvTemplate();
    toast.success('CSV template downloaded');
  };

  const handleText = () => {
    setOpen(false);
    downloadTextTemplate();
    toast.success('Text example downloaded');
  };

  return (
    <div ref={menuRef} className="relative inline-block">
      <Button
        variant="secondary"
        size="sm"
        loading={busy}
        aria-haspopup="menu"
        aria-expanded={open}
        leftIcon={<Download className="h-4 w-4" />}
        rightIcon={<ChevronDown className="h-3.5 w-3.5 opacity-70" />}
        onClick={() => setOpen((prev) => !prev)}
      >
        Download template
      </Button>

      {open && (
        <div
          role="menu"
          aria-label="Download template options"
          className="absolute right-0 z-30 mt-2 w-64 rounded-2xl border border-border-strong bg-surface-elevated p-1.5 shadow-[var(--shadow-modal)]"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => void handleExcel()}
            className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors duration-200 hover:bg-surface-hover cursor-pointer"
          >
            <FileSpreadsheet
              className="mt-0.5 h-4 w-4 shrink-0 text-accent-bright"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink-primary">
                Excel template (.xlsx)
              </p>
              <p className="text-xs text-ink-secondary">
                Includes examples and a how-to sheet
              </p>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={handleCsv}
            className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors duration-200 hover:bg-surface-hover cursor-pointer"
          >
            <Table2
              className="mt-0.5 h-4 w-4 shrink-0 text-accent-bright"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink-primary">
                CSV template (.csv)
              </p>
              <p className="text-xs text-ink-secondary">
                Opens cleanly in Excel or Sheets
              </p>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={handleText}
            className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors duration-200 hover:bg-surface-hover cursor-pointer"
          >
            <FileText
              className="mt-0.5 h-4 w-4 shrink-0 text-accent-bright"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink-primary">
                Text example (.txt)
              </p>
              <p className="text-xs text-ink-secondary">
                Shows the numbered paste format
              </p>
            </div>
          </button>
        </div>
      )}
    </div>
  );
};
