'use client';

import React, { useState } from 'react';
import {
  Tag,
  Plus,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { MoneyText } from '@/components/common/MoneyText';
import { AdminConfirmDialog } from '@/components/admin/ConfirmDialog';
import { AdminEmptyState } from '@/components/admin/AdminEmptyState';
import { toast } from 'sonner';

interface CouponItem {
  id: string;
  code: string;
  discountType: 'FLAT' | 'PERCENTAGE';
  discountValue: number; // paise for FLAT, bps for PERCENTAGE
  maxDiscountPaise?: number;
  minBookingPaise: number;
  totalUsageLimit: number;
  currentUsageCount: number;
  validFrom: string;
  validUntil: string;
  active: boolean;
}

export default function AdminCouponsManagementPage() {
  const [coupons, setCoupons] = useState<CouponItem[]>([]);

  const [selectedCoupon, setSelectedCoupon] = useState<CouponItem | null>(null);
  const [toggleDialogOpen, setToggleDialogOpen] = useState(false);

  const handleToggle = async (reason: string) => {
    if (!selectedCoupon) return;
    setCoupons((prev) =>
      prev.map((c) =>
        c.id === selectedCoupon.id ? { ...c, active: !c.active } : c
      )
    );
    toast.success(`Coupon ${selectedCoupon.code} active state toggled. Audit reason: ${reason}`);
    setToggleDialogOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-foreground tracking-tight flex items-center gap-2">
            <Tag className="w-6 h-6 text-primary" />
            <span>Platform Coupons & Promotions</span>
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Create platform-funded promotional discount codes with strict integer paise caps and usage limits.
          </p>
        </div>

        <Button
          size="sm"
          variant="outline"
          className="h-8 text-xs font-bold"
          disabled
          title="Platform-level coupons require owner-level setup until platform promotion APIs are enabled"
        >
          <Plus className="w-3.5 h-3.5 mr-1.5" />
          Manage via Partner Coupons
        </Button>
      </div>

      {/* Coupons Table or Empty State */}
      {coupons.length === 0 ? (
        <AdminEmptyState
          title="No platform-wide coupons active"
          description="Promotional discount codes are currently managed per turf partner via the Owner Portal's Coupons section."
        />
      ) : (
        <div className="bg-card rounded-2xl border border-border shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/40 border-b border-border text-[11px] font-bold text-muted-foreground uppercase">
                <tr>
                  <th className="py-3 px-4">Coupon Code</th>
                  <th className="py-3 px-4">Discount Type & Value</th>
                  <th className="py-3 px-4 text-right">Min Booking Amount</th>
                  <th className="py-3 px-4 text-right">Max Discount Cap</th>
                  <th className="py-3 px-4 text-center">Usage Stats</th>
                  <th className="py-3 px-4">Validity Window</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {coupons.map((c) => (
                  <tr key={c.id} className="hover:bg-muted/20 transition-colors">
                    <td className="py-3 px-4">
                      <span className="font-mono font-black text-foreground text-sm tracking-wide bg-muted/40 px-2 py-0.5 rounded-lg border border-border">
                        {c.code}
                      </span>
                    </td>

                    <td className="py-3 px-4 font-medium text-foreground">
                      {c.discountType === 'FLAT' ? (
                        <span className="font-mono font-bold text-emerald-600">
                          Flat <MoneyText amountPaise={c.discountValue} />
                        </span>
                      ) : (
                        <span className="font-mono font-bold text-emerald-600">
                          {(c.discountValue / 100).toFixed(0)}% Off
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-right font-mono">
                      <MoneyText amountPaise={c.minBookingPaise} />
                    </td>

                    <td className="py-3 px-4 text-right font-mono">
                      {c.maxDiscountPaise ? (
                        <MoneyText amountPaise={c.maxDiscountPaise} />
                      ) : (
                        <span className="text-muted-foreground italic">No Cap</span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-center font-mono">
                      <span className="font-bold text-foreground">{c.currentUsageCount}</span>
                      <span className="text-muted-foreground"> / {c.totalUsageLimit}</span>
                    </td>

                    <td className="py-3 px-4 text-[11px] text-muted-foreground font-mono">
                      {new Date(c.validFrom).toLocaleDateString('en-IN')} -{' '}
                      {new Date(c.validUntil).toLocaleDateString('en-IN')}
                    </td>

                    <td className="py-3 px-4 text-center">
                      <Badge
                        variant={c.active ? 'default' : 'outline'}
                        className="text-[10px] font-mono"
                      >
                        {c.active ? 'ACTIVE' : 'DISABLED'}
                      </Badge>
                    </td>

                    <td className="py-3 px-4 text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => {
                          setSelectedCoupon(c);
                          setToggleDialogOpen(true);
                        }}
                      >
                        {c.active ? 'Deactivate' : 'Activate'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Confirmation Dialog */}
      {selectedCoupon && (
        <AdminConfirmDialog
          open={toggleDialogOpen}
          onOpenChange={setToggleDialogOpen}
          title={`${selectedCoupon.active ? 'Deactivate' : 'Activate'} Coupon: ${selectedCoupon.code}`}
          description={`Toggling coupon status will affect player checkout discounts across the entire platform.`}
          actionLabel={selectedCoupon.active ? 'Deactivate Coupon' : 'Activate Coupon'}
          variant={selectedCoupon.active ? 'destructive' : 'default'}
          requireReason={true}
          minReasonLength={10}
          onConfirm={handleToggle}
        />
      )}
    </div>
  );
}
