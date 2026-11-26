'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Users,
  Search,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { StatusBadge } from '@/components/common/StatusBadge';
import { MaskedValue } from '@/components/admin/MaskedValue';
import { AdminConfirmDialog } from '@/components/admin/ConfirmDialog';
import { AdminLoadingSkeleton } from '@/components/admin/AdminLoadingSkeleton';
import { AdminErrorState } from '@/components/admin/AdminErrorState';
import { AdminEmptyState } from '@/components/admin/AdminEmptyState';
import { getBrowserApiClient } from '@/lib/api/browser';
import { toast } from 'sonner';

interface UserDirectoryItem {
  id: string;
  name?: string;
  displayName?: string;
  phone?: string;
  email?: string;
  roles: Array<'PLAYER' | 'OWNER' | 'STAFF' | 'ADMIN' | 'SUPER_ADMIN'>;
  status: 'ACTIVE' | 'BLOCKED' | 'SUSPENDED';
  bookingsCount?: number;
  createdAt: string;
}

export default function AdminUsersDirectoryPage() {
  const client = getBrowserApiClient();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');

  const [selectedUser, setSelectedUser] = useState<UserDirectoryItem | null>(null);
  const [roleDialogOpen, setRoleDialogOpen] = useState(false);
  const [targetRole, setTargetRole] = useState<'ADMIN' | 'PLAYER'>('ADMIN');

  // Fetch real users from API
  const {
    data: usersData,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['admin-users-list', search],
    queryFn: async () => {
      const res = await client.admin.getUsers({
        search: search || undefined,
        limit: 50,
      });
      return Array.isArray(res) ? res : res?.items || res?.data || [];
    },
    staleTime: 30000,
  });

  const allUsers: UserDirectoryItem[] = (usersData as UserDirectoryItem[]) || [];

  const filteredUsers = allUsers.filter((u) => {
    const matchesRole =
      roleFilter === 'ALL' ||
      u.roles?.includes(roleFilter as UserDirectoryItem['roles'][number]);
    const nameStr = u.name || u.displayName || '';
    const matchesSearch =
      !search ||
      nameStr.toLowerCase().includes(search.toLowerCase()) ||
      (u.email && u.email.toLowerCase().includes(search.toLowerCase())) ||
      (u.phone && u.phone.includes(search));
    return matchesRole && matchesSearch;
  });

  const handleRoleChange = async (reason: string) => {
    if (!selectedUser) return;
    try {
      await client.admin.updateUserRole(selectedUser.id, {
        role: targetRole,
        reason,
      });
      toast.success(`Role for ${selectedUser.name || selectedUser.displayName} updated to ${targetRole}.`);
      setRoleDialogOpen(false);
      refetch();
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to update user role.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl sm:text-2xl font-black text-foreground tracking-tight flex items-center gap-2">
          <Users className="w-6 h-6 text-primary" />
          <span>Users & Administrators Directory</span>
        </h1>
        <p className="text-xs text-muted-foreground mt-1">
          Search player profiles, manage administrative RBAC role assignments, and review security activity.
        </p>
      </div>

      {/* Filter and Search */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex border-b sm:border-b-0 border-border gap-1 overflow-x-auto pb-2 sm:pb-0">
          {(['ALL', 'PLAYER', 'OWNER', 'ADMIN', 'SUPER_ADMIN'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRoleFilter(r)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                roleFilter === r
                  ? 'bg-primary text-primary-foreground font-bold shadow-xs'
                  : 'bg-muted/30 text-muted-foreground hover:bg-muted/60 hover:text-foreground'
              }`}
            >
              {r === 'ALL' ? 'All Accounts' : r.replace(/_/g, ' ')}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, phone, email..."
            className="pl-8 text-xs h-9"
          />
        </div>
      </div>

      {/* Users Table */}
      {isLoading ? (
        <AdminLoadingSkeleton rows={6} variant="table" />
      ) : isError ? (
        <AdminErrorState
          title="Failed to load users"
          message={(error as Error)?.message || 'Could not fetch user directory from server.'}
          onRetry={() => refetch()}
        />
      ) : filteredUsers.length === 0 ? (
        <AdminEmptyState
          title="No users found"
          description="There are currently no real users matching your search filters."
        />
      ) : (
        <div className="bg-card rounded-2xl border border-border shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/40 border-b border-border text-[11px] font-bold text-muted-foreground uppercase">
                <tr>
                  <th className="py-3 px-4">User Dossier</th>
                  <th className="py-3 px-4">Contact Phone</th>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4">Assigned Roles</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-center">Created</th>
                  <th className="py-3 px-4 text-right">RBAC Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-muted/20 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-bold text-foreground">{u.name || u.displayName || 'Unnamed User'}</div>
                      <span className="font-mono text-[10px] text-muted-foreground">{u.id}</span>
                    </td>

                    <td className="py-3 px-4 font-mono">
                      <MaskedValue
                        entity="USER"
                        id={u.id}
                        field="phone"
                        maskedValue={u.phone || '+91 98*** *****'}
                      />
                    </td>

                    <td className="py-3 px-4 font-mono">
                      <MaskedValue
                        entity="USER"
                        id={u.id}
                        field="email"
                        maskedValue={u.email || 'user@example.com'}
                      />
                    </td>

                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1">
                        {(u.roles || []).map((r) => (
                          <Badge
                            key={r}
                            variant={r.includes('ADMIN') ? 'destructive' : 'outline'}
                            className="text-[10px] font-mono py-0 px-1.5"
                          >
                            {r}
                          </Badge>
                        ))}
                      </div>
                    </td>

                    <td className="py-3 px-4 text-center">
                      <StatusBadge status={u.status === 'BLOCKED' ? 'SUSPENDED' : u.status} />
                    </td>

                    <td className="py-3 px-4 text-center font-mono text-muted-foreground text-[11px]">
                      {u.createdAt ? new Date(u.createdAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      }) : 'N/A'}
                    </td>

                    <td className="py-3 px-4 text-right">
                      {!u.roles?.includes('SUPER_ADMIN') && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => {
                            setSelectedUser(u);
                            setTargetRole(u.roles?.includes('ADMIN') ? 'PLAYER' : 'ADMIN');
                            setRoleDialogOpen(true);
                          }}
                        >
                          {u.roles?.includes('ADMIN') ? (
                            <span>Revoke Admin</span>
                          ) : (
                            <span className="text-primary font-bold">Grant Admin</span>
                          )}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Role Change Confirmation Dialog */}
      {selectedUser && (
        <AdminConfirmDialog
          open={roleDialogOpen}
          onOpenChange={setRoleDialogOpen}
          title={`Modify RBAC Role: ${selectedUser.name || selectedUser.displayName}`}
          description={`You are changing role permissions to ${targetRole}. Modifying administrative permissions requires a mandatory audit log justification.`}
          actionLabel="Apply Role Modification"
          variant={targetRole === 'ADMIN' ? 'destructive' : 'default'}
          requireReason={true}
          minReasonLength={10}
          onConfirm={handleRoleChange}
        />
      )}
    </div>
  );
}
