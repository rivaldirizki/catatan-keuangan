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

  it('should compute company real balance dynamically and recalculate on transaction/debt edit', async () => {
    const owner = await AuthService.register('DynOwner', `dyn_${Date.now()}@co.com`, 'secret123');
    const comp = await CompanyService.createCompany(owner.user.id, 'PT Dinamis Sejahtera');
    const compWallets = await WalletService.getWallets(owner.user.id, null, false, comp.id, true);
    const compWallet = compWallets[0];

    // 1. Capital debt: 10M principal + 500k interest
    const debt = await DebtService.createDebt(
      owner.user.id, 'payable', 'Investor A', 10500000, '2027-02-01', 'Modal awal', 'company', null, comp.id, 1, null, '2026-12-05', 10000000, 500000, compWallet.id
    );
    // 2. General non-project income 2M & expense 500k
    await TransactionService.recordIncome(owner.user.id, compWallet.id, null, 2000000, '2026-12-05', 'Jasa umum', false, null, null, comp.id, true);
    const genExp = await TransactionService.recordExpense(owner.user.id, compWallet.id, null, 500000, '2026-12-05', 'Listrik kantor', false, null, null, comp.id, true);
    // 3. Project income 5M & expense 1.5M -> margin 3.5M
    const proj = await ProjectService.createProject(comp.id, owner.user.id, { name: 'Web App', target_budget: 5000000 });
    await ProjectService.recordTransaction(owner.user.id, comp.id, proj.id, { wallet_id: compWallet.id, type: 'income', amount: 5000000 });
    const projExp = await ProjectService.recordTransaction(owner.user.id, comp.id, proj.id, { wallet_id: compWallet.id, type: 'expense', amount: 1500000 });

    // Real balance = (2M - 500k) + (10M - 0) + (5M - 1.5M) = 1.5M + 10M + 3.5M = 15M
    let summary = await CompanyService.getCompanySummary(comp.id);
    assert.equal(summary.general_net, 1500000);
    assert.equal(summary.debt_net, 10000000);
    assert.equal(summary.total_project_margin, 3500000);
    assert.equal(summary.real_balance, 15000000);

    // Edit general expense 500k -> 1M, and project expense 1.5M -> 2M
    await TransactionService.updateTransaction(owner.user.id, genExp.id, { amount: 1000000 }, comp.id);
    await TransactionService.updateTransaction(owner.user.id, projExp.id, { amount: 2000000 }, comp.id);
    // Edit debt principal 10M -> 12M
    await DebtService.updateDebt(owner.user.id, debt.id, { principal_amount: 12000000, interest_amount: 500000 });

    // New real balance = (2M - 1M) + 12M + (5M - 2M) = 1M + 12M + 3M = 16M
    summary = await CompanyService.getCompanySummary(comp.id);
    assert.equal(summary.general_net, 1000000);
    assert.equal(summary.debt_net, 12000000);
    assert.equal(summary.total_project_margin, 3000000);
    assert.equal(summary.real_balance, 16000000);
  });
});
