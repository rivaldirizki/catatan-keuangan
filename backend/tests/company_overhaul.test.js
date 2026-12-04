import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AuthService } from '../src/services/auth.service.js';
import { CompanyService } from '../src/services/company.service.js';
import { WalletService } from '../src/services/wallet.service.js';
import { TransactionService } from '../src/services/transaction.service.js';
import { ProjectService } from '../src/services/project.service.js';
import { DebtService } from '../src/services/debt.service.js';

describe('Company Overhaul Test Suite', () => {
  it('should strictly isolate personal and company wallets & transactions', async () => {
    const owner = await AuthService.register('Owner', `owner_${Date.now()}@co.com`, 'secret123');
    const comp = await CompanyService.createCompany(owner.user.id, 'PT Sukses Mandiri');

    // Personal wallet
    const personalWallet = await WalletService.createWallet(owner.user.id, 'Dompet Pribadi', 500000, 'personal');

    const personalWallets = await WalletService.getWallets(owner.user.id, null, false, comp.id, false);
    assert.ok(personalWallets.some(w => w.id === personalWallet.id));
    assert.ok(!personalWallets.some(w => w.scope === 'company'), 'Personal view must NOT include company wallets');

    const companyWallets = await WalletService.getWallets(owner.user.id, null, false, comp.id, true);
    assert.ok(companyWallets.every(w => w.scope === 'company'), 'Company view must ONLY include company wallets');
    assert.ok(!companyWallets.some(w => w.id === personalWallet.id));
  });

  it('should allow negative balance on company, project, and personal expenses', async () => {
    const owner = await AuthService.register('OwnerMinus', `minus_${Date.now()}@co.com`, 'secret123');
    const comp = await CompanyService.createCompany(owner.user.id, 'PT Minus Aman');
    const compWallets = await WalletService.getWallets(owner.user.id, null, false, comp.id, true);
    const compWallet = compWallets[0];

    // General company expense on 0 balance -> becomes -250000
    const exp = await TransactionService.recordExpense(
      owner.user.id, compWallet.id, null, 250000, '2026-12-04', 'Biaya ATK', false, null, null, comp.id, true, '/uploads/receipts/test.jpg'
    );
    assert.equal(exp.new_wallet_balance, -250000);
    assert.equal(exp.receipt_url, '/uploads/receipts/test.jpg');

    // Project expense further drops balance to -750000
    const proj = await ProjectService.createProject(comp.id, owner.user.id, { name: 'Proyek A', target_budget: 1000000 });
    const projTx = await ProjectService.recordTransaction(owner.user.id, comp.id, proj.id, {
      wallet_id: compWallet.id,
      type: 'expense',
      amount: 500000,
      notes: 'Belanja bahan',
      receipt_url: '/uploads/receipts/proj.jpg'
    });
    assert.equal(projTx.wallet_balance, -750000);
    assert.equal(projTx.receipt_url, '/uploads/receipts/proj.jpg');
  });

  it('should credit company wallet on capital debt borrow (principal + interest) and deduct on repayment', async () => {
    const owner = await AuthService.register('Boss', `boss_${Date.now()}@co.com`, 'secret123');
    const staff = await AuthService.register('Staff', `staff_${Date.now()}@co.com`, 'secret123');
    const comp = await CompanyService.createCompany(owner.user.id, 'PT Modal Jaya');
    await CompanyService.joinCompany(staff.user.id, comp.invite_code);

    const compWallets = await WalletService.getWallets(owner.user.id, null, false, comp.id, true);
    const compWallet = compWallets[0];

    // Borrow 10.000.000 principal + 1.000.000 interest = 11.000.000 total to repay
    const debt = await DebtService.createDebt(
      owner.user.id,
      'payable',
      'Bank Modal',
      11000000,
      '2027-01-01',
      'Pinjaman modal kerja',
      'company',
      null,
      comp.id,
      1,
      null,
      '2026-12-04',
      10000000,
      1000000,
      compWallet.id
    );

    assert.equal(debt.principal_amount, 10000000);
    assert.equal(debt.interest_amount, 1000000);
    assert.equal(debt.total_amount, 11000000);
    assert.equal(debt.new_wallet_balance, 10000000);

    // Staff repays 3.000.000 from company wallet
    const payRes = await DebtService.recordPayment(staff.user.id, debt.id, compWallet.id, 3000000, '2026-12-05', 'Cicilan 1');
    assert.equal(payRes.remaining_amount, 8000000);
    assert.equal(payRes.new_wallet_balance, 7000000);
  });
});
