'use client';

import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { ShieldCheck, X, FileText, AlertCircle } from 'lucide-react';

export interface KycDocumentViewerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  document: {
    type: string;
    downloadUrl: string;
    contentType?: string;
  } | null;
}

export function KycDocumentViewer({
  open,
  onOpenChange,
  document: doc,
}: KycDocumentViewerProps) {
  if (!doc) return null;

  const isPdf =
    doc.contentType?.includes('pdf') ||
    doc.downloadUrl.toLowerCase().includes('.pdf');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-4xl max-h-[90vh] flex flex-col p-0 overflow-hidden rounded-2xl"
        onContextMenu={e => e.preventDefault()} // Suppress context menu / saving
      >
        {/* Header */}
        <DialogHeader className="p-4 sm:p-5 border-b border-border bg-card flex flex-row items-center justify-between space-y-0">
          <div>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <FileText className="w-4 h-4 text-primary" />
              <span>KYC Document: {doc.type.replace(/_/g, ' ')}</span>
            </DialogTitle>
            <DialogDescription className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>Viewing is strictly monitored and audit-logged. Downloads are disabled.</span>
            </DialogDescription>
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="h-8 w-8 p-0 rounded-full"
            aria-label="Close document viewer"
          >
            <X className="w-4 h-4" />
          </Button>
        </DialogHeader>

        {/* Content Preview Container */}
        <div
          className="flex-1 bg-muted/30 overflow-auto p-4 flex items-center justify-center min-h-[450px]"
          onContextMenu={e => e.preventDefault()}
        >
          {isPdf ? (
            <iframe
              src={`${doc.downloadUrl}#toolbar=0&navpanes=0`}
              title="KYC PDF Document"
              className="w-full h-[650px] rounded-xl border border-border shadow-xs"
            />
          ) : (
            <div className="relative max-w-full max-h-[650px] flex items-center justify-center select-none">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={doc.downloadUrl}
                alt={`KYC ${doc.type}`}
                className="max-h-[600px] w-auto object-contain rounded-xl shadow-md border border-border pointer-events-none"
              />
            </div>
          )}
        </div>

        {/* Bottom Banner */}
        <div className="p-3 bg-card border-t border-border flex items-center justify-between text-xs text-muted-foreground px-5">
          <div className="flex items-center gap-1.5 text-[11px]">
            <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
            <span>Ephemeral presigned URL expires in 5 minutes. URL is cleared on modal close.</span>
          </div>

          <Button
            size="sm"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="text-xs h-7"
          >
            Done Viewing
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
