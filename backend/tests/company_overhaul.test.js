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

  it('should auto-calculate project subtotal, DPP (11/12), PPN 12%, Grand Total, PPh 22 (1.5%), and Netto', async () => {
    const owner = await AuthService.register('TaxOwner', `tax_${Date.now()}@co.com`, 'secret123');
    const comp = await CompanyService.createCompany(owner.user.id, 'PT Pajak Akurat');

    // Nilai pekerjaan = 100.000.000, Fee Mgt = 20.000.000 -> Subtotal = 120.000.000
    // DPP = round(11/12 * 120.000.000) = 110.000.000
    // PPN 12% = 12% * 110.000.000 = 13.200.000
    // Grand Total = 120.000.000 + 13.200.000 = 133.200.000
    // PPh 22 = 1.5% * 120.000.000 = 1.800.000
    // Netto = 133.200.000 - 13.200.000 - 1.800.000 = 118.200.000
    const proj = await ProjectService.createProject(comp.id, owner.user.id, {
      name: 'Proyek Pengadaan',
      job_value: 100000000,
      fee_management: 20000000,
      invoice_number: 'INV/2026/100',
      invoice_pdf_url: '/uploads/invoices/inv-100.pdf'
    });

    assert.equal(proj.job_value, 100000000);
    assert.equal(proj.fee_management, 20000000);
    assert.equal(proj.subtotal_amount, 120000000);
    assert.equal(proj.dpp_amount, 110000000);
    assert.equal(proj.ppn_amount, 13200000);
    assert.equal(proj.grand_total, 133200000);
    assert.equal(proj.pph_amount, 1800000);
    assert.equal(proj.netto_amount, 118200000);
    assert.equal(proj.invoice_pdf_url, '/uploads/invoices/inv-100.pdf');
  });

  it('should compute client cashback, manage project docs, and allow client payment claim -> company ACC', async () => {
    const owner = await AuthService.register('LincBoss', `linc_${Date.now()}@co.com`, 'secret123');
    const clientA = await AuthService.register('Bappenas Mila', `mila_${Date.now()}@bappenas.go.id`, 'secret123');
    const clientB = await AuthService.register('Other Client', `other_${Date.now()}@client.com`, 'secret123');
    const comp = await CompanyService.createCompany(owner.user.id, 'LINC');
    const compWallets = await WalletService.getWallets(owner.user.id, null, false, comp.id, true);

    // Fee mgt = 10.000.000, cashback 20% -> 2.000.000
    const proj = await ProjectService.createProject(comp.id, owner.user.id, {
      name: 'Proyek Bappenas',
      job_value: 50000000,
      fee_management: 10000000,
      client_user_id: clientA.user.id,
      client_cashback_percent: 20
    });
    assert.equal(proj.client_cashback_percent, 20);
    assert.equal(proj.client_cashback_amount, 2000000);

    // Add document
    const doc = await ProjectService.addDocument(comp.id, proj.id, owner.user.id, {
      title: 'BAST Lapangan',
      file_name: 'bast.pdf',
      file_url: '/uploads/project-docs/bast.pdf',
      file_type: 'pdf',
      file_size: 102400
    });
    assert.equal(doc.title, 'BAST Lapangan');

    const clientDashboard = await ProjectService.getClientProjects(clientA.user.id);
    assert.equal(clientDashboard.projects.length, 1);
    assert.equal(clientDashboard.projects[0].documents_count, 1);

    // Client B cannot access Client A's project
    await assert.rejects(
      () => ProjectService.getClientProjectById(clientB.user.id, proj.id),
      /Akses ditolak/i
    );

    // Client A submits payment claim
    const claim = await ProjectService.submitPaymentClaim(clientA.user.id, proj.id, {
      amount: 30000000,
      transfer_date: '2026-12-15',
      proof_url: '/uploads/project-docs/tf.jpg',
      notes: 'Termin 1 Bappenas'
    });
    assert.equal(claim.status, 'pending');

    // Internal expense (is_client_visible = false) vs Client-visible expense (is_client_visible = true)
    await ProjectService.recordTransaction(owner.user.id, comp.id, proj.id, {
      wallet_id: compWallets[0].id,
      type: 'expense',
      amount: 500000,
      notes: 'Belanja internal'
    });
    await ProjectService.recordTransaction(owner.user.id, comp.id, proj.id, {
      wallet_id: compWallets[0].id,
      type: 'expense',
      amount: 2000000,
      notes: 'Transfer Cashback Client',
      is_client_visible: true
    });

    // Company owner approves claim -> records project income & credits company wallet
    const acc = await ProjectService.approvePaymentClaim(comp.id, owner.user.id, proj.id, claim.id, {
      wallet_id: compWallets[0].id,
      mark_paid: true
    });
    assert.equal(acc.status, 'approved');
    assert.equal(acc.project_income, 30000000);
    assert.equal(acc.wallet_balance, 27500000);
    assert.equal(acc.payment_status, 'paid');

    // Client detail only shows income (30M) and client-visible expense (2M), NOT internal expense (500k)
    const clientDetail = await ProjectService.getClientProjectById(clientA.user.id, proj.id);
    assert.equal(clientDetail.transactions.length, 2);
    assert.ok(!clientDetail.transactions.some(t => t.notes === 'Belanja internal'));

    // Client cannot submit another payment claim once income/paid is already recorded
    await assert.rejects(
      () => ProjectService.submitPaymentClaim(clientA.user.id, proj.id, {
        amount: 1000000,
        proof_url: '/uploads/project-docs/tf2.jpg'
      }),
      /sudah tercatat/i
    );

    // Cashback History: project is paid so cashback (2,000,000) is Siap Dicairkan
    let cbHist = await ProjectService.getClientCashbackHistory(clientA.user.id);
    assert.equal(cbHist.summary.ready_amount, 2000000);
    assert.equal(cbHist.records.length, 1);
    assert.equal(cbHist.records[0].status, 'Siap Dicairkan');

    // Client requests cashback disbursement
    const reqCb = await ProjectService.requestCashbackDisbursement(clientA.user.id, {
      project_ids: [proj.id],
      bank_name: 'BCA',
      account_number: '1234564821',
      account_name: 'Client Portal User'
    });
    assert.equal(reqCb.requested_count, 1);
    assert.equal(reqCb.total_amount, 2000000);

    cbHist = await ProjectService.getClientCashbackHistory(clientA.user.id);
    assert.equal(cbHist.summary.ready_amount, 0);
    assert.equal(cbHist.summary.processing_amount, 2000000);
    assert.equal(cbHist.records[0].status, 'Sedang Diproses');
    assert.equal(cbHist.records[0].bank_display, 'BCA •••• 4821');

    // Duplicate request is rejected
    await assert.rejects(
      () => ProjectService.requestCashbackDisbursement(clientA.user.id, {
        project_ids: [proj.id],
        bank_name: 'BCA',
        account_number: '1234564821',
        account_name: 'Client Portal User'
      }),
      /sudah diajukan/i
    );

    // Company approves & disburses cashback -> records client-visible expense & updates status to Sudah Dicairkan
    const disbId = reqCb.records[0].id;
    const disbAcc = await ProjectService.approveCashbackDisbursement(comp.id, owner.user.id, proj.id, disbId, {
      wallet_id: compWallets[0].id,
      transfer_date: '2026-12-15',
      proof_url: '/uploads/project-docs/cb-tf.jpg'
    });
    assert.equal(disbAcc.status, 'disbursed');

    cbHist = await ProjectService.getClientCashbackHistory(clientA.user.id);
    assert.equal(cbHist.summary.disbursed_amount, 2000000);
    assert.equal(cbHist.summary.disbursed_count, 1);
    assert.equal(cbHist.records[0].status, 'Sudah Dicairkan');
    assert.equal(cbHist.records[0].paid_date, '2026-12-15');
    assert.equal(cbHist.records[0].proof_url, '/uploads/project-docs/cb-tf.jpg');
  });
});
