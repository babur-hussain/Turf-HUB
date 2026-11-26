'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  FileText,
  Search,
  Code,
  Shield,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/Dialog';
import { AdminLoadingSkeleton } from '@/components/admin/AdminLoadingSkeleton';
import { AdminErrorState } from '@/components/admin/AdminErrorState';
import { AdminEmptyState } from '@/components/admin/AdminEmptyState';
import { getBrowserApiClient } from '@/lib/api/browser';

interface AuditLogEntry {
  id: string;
  action: string;
  actorEmail: string;
  actorRole: string;
  targetEntity: string;
  targetId: string;
  reason: string;
  ipAddress: string;
  timestamp: string;
  beforeSnapshot?: Record<string, unknown>;
  afterSnapshot?: Record<string, unknown>;
}

export default function AdminAuditLogPage() {
  const client = getBrowserApiClient();
  const [search, setSearch] = useState('');
  const [selectedEntry, setSelectedEntry] = useState<AuditLogEntry | null>(null);
  const [diffDialogOpen, setDiffDialogOpen] = useState(false);

  // Fetch real audit logs from API
  const {
    data: auditLogsData,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['admin-audit-logs', search],
    queryFn: async () => {
      const res = await client.admin.getAuditLogs({
        search: search || undefined,
        limit: 50,
      });
      return Array.isArray(res) ? res : res?.data || res?.items || [];
    },
    staleTime: 15000,
  });

  const allLogs: AuditLogEntry[] = (auditLogsData as AuditLogEntry[]) || [];

  const filteredLogs = allLogs.filter((l) => {
    return (
      !search ||
      l.action?.toLowerCase().includes(search.toLowerCase()) ||
      l.actorEmail?.toLowerCase().includes(search.toLowerCase()) ||
      l.targetId?.toLowerCase().includes(search.toLowerCase()) ||
      l.reason?.toLowerCase().includes(search.toLowerCase())
    );
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl sm:text-2xl font-black text-foreground tracking-tight flex items-center gap-2">
          <FileText className="w-6 h-6 text-primary" />
          <span>Immutable Audit Log Trail</span>
        </h1>
        <p className="text-xs text-muted-foreground mt-1">
          Every administrative action, KYC decision, PII reveal, commission change, and refund is strictly recorded with actor attribution.
        </p>
      </div>

      {/* Search */}
      <div className="flex items-center justify-between gap-4">
        <div className="relative w-full sm:w-80">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search action, actor, target ID, reason..."
            className="pl-8 text-xs h-9"
          />
        </div>
      </div>

      {/* Audit Log Table */}
      {isLoading ? (
        <AdminLoadingSkeleton rows={6} variant="table" />
      ) : isError ? (
        <AdminErrorState
          title="Failed to load audit logs"
          message={(error as Error)?.message || 'Could not fetch audit trail from server.'}
          onRetry={() => refetch()}
        />
      ) : filteredLogs.length === 0 ? (
        <AdminEmptyState
          title="No audit log entries recorded"
          description="Administrative mutations, KYC verifications, and refunds will be captured here."
        />
      ) : (
        <div className="bg-card rounded-2xl border border-border shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/40 border-b border-border text-[11px] font-bold text-muted-foreground uppercase">
                <tr>
                  <th className="py-3 px-4">Timestamp & IP</th>
                  <th className="py-3 px-4">Action Event</th>
                  <th className="py-3 px-4">Admin Actor</th>
                  <th className="py-3 px-4">Target Entity</th>
                  <th className="py-3 px-4">Typed Justification Reason</th>
                  <th className="py-3 px-4 text-right">State Diff</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-muted/20 transition-colors">
                    <td className="py-3 px-4 font-mono text-[11px] text-muted-foreground">
                      <div>
                        {new Date(log.timestamp).toLocaleString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          hour: 'numeric',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </div>
                      <span className="text-[10px] text-muted-foreground block">{log.ipAddress}</span>
                    </td>

                    <td className="py-3 px-4">
                      <Badge variant="outline" className="font-mono text-[10px] font-bold">
                        {log.action}
                      </Badge>
                    </td>

                    <td className="py-3 px-4">
                      <span className="font-bold text-foreground block">{log.actorEmail}</span>
                      <span className="text-[10px] text-muted-foreground font-mono">{log.actorRole}</span>
                    </td>

                    <td className="py-3 px-4 font-mono">
                      <span className="text-muted-foreground">{log.targetEntity}: </span>
                      <span className="font-bold text-foreground">{log.targetId}</span>
                    </td>

                    <td className="py-3 px-4 max-w-xs text-muted-foreground leading-relaxed italic">
                      &quot;{log.reason}&quot;
                    </td>

                    <td className="py-3 px-4 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs font-mono"
                        onClick={() => {
                          setSelectedEntry(log);
                          setDiffDialogOpen(true);
                        }}
                      >
                        <Code className="w-3.5 h-3.5 mr-1 text-primary" />
                        View Diff
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Before / After JSON Diff Dialog */}
      {selectedEntry && (
        <Dialog open={diffDialogOpen} onOpenChange={setDiffDialogOpen}>
          <DialogContent className="max-w-2xl bg-card">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base font-bold">
                <Shield className="w-4 h-4 text-primary" />
                <span>State Mutation Diff: {selectedEntry.action}</span>
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Target Entity: {selectedEntry.targetEntity} ({selectedEntry.targetId}) · Actor: {selectedEntry.actorEmail}
              </DialogDescription>
            </DialogHeader>

            <div className="grid grid-cols-2 gap-3 pt-2 text-xs">
              <div className="space-y-1">
                <span className="font-bold text-[11px] text-muted-foreground uppercase">Before Mutation</span>
                <pre className="p-3 rounded-xl bg-muted/40 border border-border font-mono text-[11px] overflow-x-auto text-foreground">
                  {JSON.stringify(selectedEntry.beforeSnapshot || {}, null, 2)}
                </pre>
              </div>

              <div className="space-y-1">
                <span className="font-bold text-[11px] text-emerald-600 uppercase">After Mutation</span>
                <pre className="p-3 rounded-xl bg-emerald-500/5 border border-emerald-500/20 font-mono text-[11px] overflow-x-auto text-foreground">
                  {JSON.stringify(selectedEntry.afterSnapshot || {}, null, 2)}
                </pre>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-muted/20 border border-border text-xs text-muted-foreground italic mt-2">
              Justification Note: &quot;{selectedEntry.reason}&quot;
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
