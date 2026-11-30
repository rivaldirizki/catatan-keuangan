import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import { db } from '../src/config/database.js';
import { AuthService } from '../src/services/auth.service.js';
import { CompanyService } from '../src/services/company.service.js';
import { ProjectService } from '../src/services/project.service.js';
import { WalletService } from '../src/services/wallet.service.js';
import { CoaService } from '../src/services/coa.service.js';
import { PoService } from '../src/services/po.service.js';
import { TransactionService } from '../src/services/transaction.service.js';

describe('Chart of Accounts (COA) & Purchase Order Split Payment (TDD)', () => {
  beforeEach(() => {
    db.mock.reset();
  });

  it('should auto-seed default COA accounts and allow adding custom bank accounts', async () => {
    const ceo = await AuthService.register('CEO', 'ceo_coa@biz.com', 'secret123');
    const comp = await CompanyService.createCompany(ceo.user.id, 'PT Linc Sejahtera');

    const paymentCoas = await CoaService.getCoaList(comp.id, { paymentOnly: true });
    assert.ok(paymentCoas.length >= 5);
    assert.ok(paymentCoas.some(c => c.code === '1102' && c.name === 'Bank BCA'));
    assert.ok(paymentCoas.some(c => c.code === '1103' && c.name === 'Bank BRI'));

    // Add custom bank account
    const bni = await CoaService.createCoa(comp.id, {
      code: '1106',
      name: 'Bank BNI Giro',
      account_type: 'asset',
      is_payment_account: true
    });
    assert.strictEqual(bni.code, '1106');
    assert.strictEqual(bni.is_payment_account, true);

    // Reject duplicate COA code
    await assert.rejects(async () => {
      await CoaService.createCoa(comp.id, { code: '1106', name: 'Duplicate BNI' });
    }, /sudah terdaftar/i);
  });

  it('should support Split Payment across multiple COA bank accounts in one transaction and update cashflow ledger & project expense', async () => {
    const ceo = await AuthService.register('CEO', 'ceo_po@biz.com', 'secret123');
    const comp = await CompanyService.createCompany(ceo.user.id, 'PT Linc Split');
    const compWallet = await WalletService.createWallet(ceo.user.id, 'Kas Operasional', 50000000, 'company', null, comp.id);

    const proj = await ProjectService.createProject(comp.id, ceo.user.id, {
      invoice_number: 'INV-2026-88',
      name: 'Instalasi Jaringan Bitung',
      billing_amount: 100000000
    });

    const coas = await CoaService.getCoaList(comp.id, { paymentOnly: true });
    const bca = coas.find(c => c.code === '1102');
    const bri = coas.find(c => c.code === '1103');
    assert.ok(bca && bri);

    // Link BCA & BRI COA to compWallet to test wallet balance sync
    await CoaService.updateCoa(comp.id, bca.id, { wallet_id: compWallet.id });
    await CoaService.updateCoa(comp.id, bri.id, { wallet_id: compWallet.id });

    // Create PO Rp 10.000.000
    const po = await PoService.createPurchaseOrder(comp.id, ceo.user.id, {
      po_number: 'PO/2026/001',
      project_id: proj.id,
      vendor_name: 'PT Vendor Kabel',
      description: 'Pembelian Kabel & Switch',
      total_amount: 10000000,
      issue_date: '2026-11-30'
    });
    assert.strictEqual(po.payment_status, 'unpaid');
    assert.strictEqual(po.remaining_amount, 10000000);

    // Split payment: Rp 6.000.000 via Bank BCA + Rp 4.000.000 via Bank BRI
    const payRes = await PoService.recordPoPayment(comp.id, ceo.user.id, po.id, {
      payment_date: '2026-11-30',
      splits: [
        { coa_id: bca.id, amount: 6000000, reference_no: 'TRF-BCA-01', notes: 'Termin dari BCA' },
        { coa_id: bri.id, amount: 4000000, reference_no: 'TRF-BRI-02', notes: 'Sisa dari BRI' }
      ]
    });

    assert.strictEqual(payRes.paid_now, 10000000);
    assert.strictEqual(payRes.paid_amount, 10000000);
    assert.strictEqual(payRes.remaining_amount, 0);
    assert.strictEqual(payRes.payment_status, 'paid');
    assert.strictEqual(payRes.payments.length, 2);
    assert.strictEqual(payRes.payments[0].payment_group_id, payRes.payments[1].payment_group_id);

    // Verify PO detail reflects both COA payments
    const poDetail = await PoService.getPurchaseOrderById(comp.id, po.id);
    assert.strictEqual(poDetail.payment_status, 'paid');
    assert.strictEqual(poDetail.payments.length, 2);
    assert.strictEqual(poDetail.payments[0].coa_name, 'Bank BCA');
    assert.strictEqual(poDetail.payments[1].coa_name, 'Bank BRI');

    // Verify Company Cashflow Ledger recorded 2 expense entries
    const ledger = await TransactionService.getCompanyCashflowLedger(comp.id);
    assert.strictEqual(ledger.entries.length, 2);
    assert.strictEqual(ledger.entries[0].cash_out, 6000000);
    assert.ok(ledger.entries[0].description.includes('Bank BCA'));
    assert.strictEqual(ledger.entries[1].cash_out, 4000000);
    assert.ok(ledger.entries[1].description.includes('Bank BRI'));
    assert.strictEqual(ledger.summary.total_cash_out, 10000000);

    // Verify project current_expense updated
    const updatedProj = await ProjectService.getProjectById(comp.id, proj.id);
    assert.strictEqual(updatedProj.current_expense, 10000000);

    // Verify wallet deducted
    const updatedWallet = await WalletService.getWalletById(compWallet.id);
    assert.strictEqual(Number(updatedWallet.balance), 40000000);
  });

  it('should rollback atomically if total split payments exceed remaining PO amount', async () => {
    const ceo = await AuthService.register('CEO', 'ceo_po2@biz.com', 'secret123');
    const comp = await CompanyService.createCompany(ceo.user.id, 'PT Rollback');
    await WalletService.createWallet(ceo.user.id, 'Kas Utama', 50000000, 'company', null, comp.id);

    const coas = await CoaService.getCoaList(comp.id, { paymentOnly: true });
    const bca = coas.find(c => c.code === '1102');
    const bri = coas.find(c => c.code === '1103');

    const po = await PoService.createPurchaseOrder(comp.id, ceo.user.id, {
      po_number: 'PO/2026/002',
      vendor_name: 'CV Supplier',
      total_amount: 5000000
    });

    await assert.rejects(async () => {
      await PoService.recordPoPayment(comp.id, ceo.user.id, po.id, {
        splits: [
          { coa_id: bca.id, amount: 3000000 },
          { coa_id: bri.id, amount: 3000000 } // Total 6M > 5M
        ]
      });
    }, /melebihi sisa tagihan/i);

    const poCheck = await PoService.getPurchaseOrderById(comp.id, po.id);
    assert.strictEqual(poCheck.paid_amount, 0);
    assert.strictEqual(poCheck.payment_status, 'unpaid');
  });
});
