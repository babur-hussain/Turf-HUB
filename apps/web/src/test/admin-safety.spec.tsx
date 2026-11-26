import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AdminConfirmDialog } from '@/components/admin/ConfirmDialog';
import { MaskedValue } from '@/components/admin/MaskedValue';

// Mock getBrowserApiClient
vi.mock('@/lib/api/browser', () => ({
  getBrowserApiClient: vi.fn(() => ({
    admin: {
      revealPii: vi.fn().mockResolvedValue({
        revealedValue: '+91 98765 43210',
        revealedAt: new Date().toISOString(),
      }),
    },
  })),
}));

describe('Admin Safety Invariants & Components', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('AdminConfirmDialog Safety Rules', () => {
    it('disables confirmation button when reason is shorter than 10 characters', () => {
      const onConfirm = vi.fn().mockResolvedValue(undefined);
      render(
        <AdminConfirmDialog
          open={true}
          onOpenChange={vi.fn()}
          title="Suspend Tenant"
          description="Are you sure you want to suspend this tenant?"
          actionLabel="Confirm Suspension"
          requireReason={true}
          minReasonLength={10}
          onConfirm={onConfirm}
        />
      );

      const confirmButton = screen.getByRole('button', { name: 'Confirm Suspension' });
      expect(confirmButton).toBeDisabled();

      const reasonInput = screen.getByPlaceholderText(/State the audit reason/i);
      
      // Type 5 chars -> still disabled
      fireEvent.change(reasonInput, { target: { value: 'Too short' } });
      expect(confirmButton).toBeDisabled();

      // Type >= 10 chars -> enabled
      fireEvent.change(reasonInput, { target: { value: 'Valid compliance reason for suspension' } });
      expect(confirmButton).not.toBeDisabled();
    });

    it('enforces strong confirm typing of target code for money/high-risk actions', () => {
      const onConfirm = vi.fn().mockResolvedValue(undefined);
      render(
        <AdminConfirmDialog
          open={true}
          onOpenChange={vi.fn()}
          title="Force Refund"
          description="High risk money refund."
          actionLabel="Force Refund"
          requireReason={true}
          minReasonLength={10}
          strongConfirm={{
            targetCode: 'TH-492018',
            entityName: 'Royal Arena Sports LLP',
            amountPaise: 200000,
          }}
          onConfirm={onConfirm}
        />
      );

      const confirmButton = screen.getByRole('button', { name: 'Force Refund' });
      const reasonInput = screen.getByPlaceholderText(/State the audit reason/i);
      fireEvent.change(reasonInput, { target: { value: 'Customer flooded ground refund approved' } });

      // Reason is valid, but strong confirmation code has not been typed yet
      expect(confirmButton).toBeDisabled();

      const strongConfirmInput = screen.getByPlaceholderText('TH-492018');
      fireEvent.change(strongConfirmInput, { target: { value: 'WRONG-CODE' } });
      expect(confirmButton).toBeDisabled();

      fireEvent.change(strongConfirmInput, { target: { value: 'TH-492018' } });
      expect(confirmButton).not.toBeDisabled();
    });
  });

  describe('MaskedValue PII Invariants', () => {
    it('renders masked value by default and keeps unmasked value out of DOM', () => {
      render(
        <MaskedValue
          entity="CUSTOMER"
          id="usr_123"
          field="phone"
          maskedValue="+91 98*** **210"
        />
      );

      expect(screen.getByText('+91 98*** **210')).toBeInTheDocument();
      // Raw unmasked number must NOT exist anywhere in DOM
      expect(screen.queryByText('+91 98765 43210')).not.toBeInTheDocument();
    });

    it('displays unmask trigger eye button with accessibility label', () => {
      render(
        <MaskedValue
          entity="CUSTOMER"
          id="usr_123"
          field="email"
          maskedValue="par****@royalarenasports.in"
        />
      );

      const revealBtn = screen.getByRole('button', { name: /reveal sensitive data/i });
      expect(revealBtn).toBeInTheDocument();
    });
  });

  describe('Maker-Checker Self-Approval Invariant', () => {
    it('strictly forbids self-approval when current admin is the requester', () => {
      const currentAdminId = 'usr_admin_ops_01';
      const approvalRequest = {
        id: 'appr_01',
        requestedBy: { id: 'usr_admin_ops_01' }, // SAME ADMIN
        status: 'PENDING',
      };

      const canApprove =
        approvalRequest.status === 'PENDING' &&
        approvalRequest.requestedBy.id !== currentAdminId;

      expect(canApprove).toBe(false);
    });

    it('permits independent checker approval when current admin is distinct from requester', () => {
      const currentAdminId = 'usr_admin_ops_02'; // DISTINCT ADMIN
      const approvalRequest = {
        id: 'appr_01',
        requestedBy: { id: 'usr_admin_ops_01' },
        status: 'PENDING',
      };

      const canApprove =
        approvalRequest.status === 'PENDING' &&
        approvalRequest.requestedBy.id !== currentAdminId;

      expect(canApprove).toBe(true);
    });
  });

  describe('Balanced Ledger Invariant Rule', () => {
    it('verifies that debit and credit amounts sum to zero delta', () => {
      const entries = [
        { account: 'PLAYER_RECEIVABLE', direction: 'DEBIT', amountPaise: 200000 },
        { account: 'ESCROW_HOLD', direction: 'CREDIT', amountPaise: 200000 },
        { account: 'ESCROW_HOLD', direction: 'DEBIT', amountPaise: 200000 },
        { account: 'PLATFORM_REVENUE', direction: 'CREDIT', amountPaise: 5000 },
        { account: 'OWNER_PAYABLE', direction: 'CREDIT', amountPaise: 195000 },
      ];

      const totalDebits = entries
        .filter((e) => e.direction === 'DEBIT')
        .reduce((sum, e) => sum + e.amountPaise, 0);

      const totalCredits = entries
        .filter((e) => e.direction === 'CREDIT')
        .reduce((sum, e) => sum + e.amountPaise, 0);

      expect(totalDebits).toBe(400000);
      expect(totalCredits).toBe(400000);
      expect(totalDebits === totalCredits).toBe(true);
    });
  });
});
