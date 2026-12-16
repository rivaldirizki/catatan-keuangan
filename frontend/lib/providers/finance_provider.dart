import 'dart:async';
import 'package:flutter/material.dart';
import '../core/network/api_client.dart';
import '../core/constants/api_constants.dart';
import '../models/category_model.dart';
import '../models/wallet_model.dart';
import '../models/transaction_model.dart';
import '../models/saving_model.dart';
import '../models/debt_model.dart';
import '../models/family_model.dart';
import '../models/project_model.dart';
import '../models/offline_sync_item.dart';
import '../services/offline_sync_service.dart';

enum AppViewMode { personal, family, company }

class FinanceProvider extends ChangeNotifier {
  final ApiClient apiClient;

  AppViewMode _currentMode = AppViewMode.personal;
  bool _isLoading = false;
  String? _errorMessage;

  bool _isOffline = false;
  bool _isSyncing = false;
  int _pendingSyncCount = 0;
  String _currentUserId = 'default';

  List<CategoryModel> _categories = [];
  List<WalletModel> _wallets = [];
  List<TransactionModel> _transactions = [];
  List<SavingModel> _savings = [];
  List<DebtModel> _debts = [];
  List<DebtReminderModel> _debtReminders = [];
  List<Map<String, dynamic>> _familyMembers = [];
  FamilyModel? _currentFamily;
  List<ProjectModel> _projects = [];
  List<Map<String, dynamic>> _companyClients = [];
  Map<String, dynamic> _companyCashflowSummary = {'total_cash_in': 0, 'total_cash_out': 0, 'final_balance': 0};
  List<Map<String, dynamic>> _companyCashflowEntries = [];
  Map<String, dynamic> _outstandingSummary = {
    'total_billing': 0,
    'total_fee_management': 0,
    'total_ppn': 0,
    'total_pph': 0,
    'total_netto': 0,
    'total_paid_netto': 0,
    'total_unpaid_netto': 0,
    'paid_count': 0,
    'unpaid_count': 0,
  };
  List<Map<String, dynamic>> _outstandingProjects = [];
  Map<String, dynamic> _capitalSummary = {'total_capital_transferred': 0, 'total_capital_remaining': 0, 'total_capital_repaid': 0};
  List<Map<String, dynamic>> _capitalInvestments = [];
  Map<String, dynamic> _cashbackSummary = {
    'requested_count': 0,
    'requested_amount': 0,
    'disbursed_count': 0,
    'disbursed_amount': 0,
  };
  List<Map<String, dynamic>> _cashbackDisbursements = [];
  Map<String, dynamic> _companySummary = {
    'cash_balance': 0,
    'total_project_margin': 0,
    'real_balance': 0,
    'total_company_debt': 0,
  };
  Timer? _autoSyncTimer;
  String? _lastSyncVersion;

  static final List<CategoryModel> defaultCategories = [
    const CategoryModel(id: 1, name: 'Makanan & Minuman', type: 'expense', color: '#EF4444', icon: 'utensils'),
    const CategoryModel(id: 2, name: 'Transportasi', type: 'expense', color: '#F97316', icon: 'car'),
    const CategoryModel(id: 3, name: 'Tagihan & Utilitas', type: 'expense', color: '#EAB308', icon: 'receipt'),
    const CategoryModel(id: 4, name: 'Belanja & Kebutuhan', type: 'expense', color: '#EC4899', icon: 'shopping-bag'),
    const CategoryModel(id: 5, name: 'Kesehatan & Medis', type: 'expense', color: '#14B8A6', icon: 'heart-pulse'),
    const CategoryModel(id: 6, name: 'Pendidikan', type: 'expense', color: '#3B82F6', icon: 'graduation-cap'),
    const CategoryModel(id: 7, name: 'Hiburan & Gaya Hidup', type: 'expense', color: '#8B5CF6', icon: 'gamepad-2'),
    const CategoryModel(id: 8, name: 'Lain-lain', type: 'expense', color: '#6B7280', icon: 'tag'),
    const CategoryModel(id: 9, name: 'Gaji Pokok', type: 'income', color: '#10B981', icon: 'briefcase'),
    const CategoryModel(id: 10, name: 'Investasi & Dividen', type: 'income', color: '#06B6D4', icon: 'trending-up'),
    const CategoryModel(id: 11, name: 'Bonus & THR', type: 'income', color: '#F59E0B', icon: 'gift'),
    const CategoryModel(id: 12, name: 'Pendapatan Usaha', type: 'income', color: '#6366F1', icon: 'store'),
    const CategoryModel(id: 13, name: 'Lain-lain', type: 'income', color: '#6B7280', icon: 'tag'),
  ];

  int _totalBalance = 0;
  int _totalIncome = 0;
  int _totalExpense = 0;
  int _netCashflow = 0;

  FinanceProvider({required this.apiClient}) {
    _categories = List.from(defaultCategories);
  }

  AppViewMode get currentMode => _currentMode;
  bool get isFamilyView => _currentMode == AppViewMode.family;
  bool get isCompanyView => _currentMode == AppViewMode.company;
  bool get isPersonalView => _currentMode == AppViewMode.personal;
  bool get isLoading => _isLoading;
  String? get errorMessage => _errorMessage;

  bool get isOffline => _isOffline;
  bool get isSyncing => _isSyncing;
  int get pendingSyncCount => _pendingSyncCount;
  String get currentUserId => _currentUserId;

  List<Map<String, dynamic>> get companyClients => _companyClients;

  int get companyCashBalance => int.tryParse(_companySummary['cash_balance']?.toString() ?? '0') ?? 0;
  int get companyProjectMargin => int.tryParse(_companySummary['total_project_margin']?.toString() ?? '0') ?? 0;
  int get companyRealBalance => int.tryParse(_companySummary['real_balance']?.toString() ?? '0') ?? 0;
  int get companyTotalDebt => int.tryParse(_companySummary['total_company_debt']?.toString() ?? '0') ?? 0;
  int get companyGeneralNet => int.tryParse(_companySummary['general_net']?.toString() ?? '0') ?? 0;
  int get companyDebtNet => int.tryParse(_companySummary['debt_net']?.toString() ?? '0') ?? 0;

  void startAutoSync() {
    _autoSyncTimer?.cancel();
    _autoSyncTimer = Timer.periodic(const Duration(seconds: 5), (_) async {
      await _checkSyncVersion();
    });
  }

  void stopAutoSync() {
    _autoSyncTimer?.cancel();
    _autoSyncTimer = null;
  }

  Future<void> _checkSyncVersion() async {
    if (_isLoading || _isSyncing) return;
    try {
      final res = await apiClient.get(ApiConstants.syncVersion);
      if (res is Map<String, dynamic> && res['version'] != null) {
        final nextVersion = res['version'].toString();
        if (_lastSyncVersion != null && _lastSyncVersion != nextVersion) {
          _lastSyncVersion = nextVersion;
          await fetchDashboard(silent: true);
        } else {
          _lastSyncVersion ??= nextVersion;
        }
      }
    } catch (_) {
      // Ignore transient network errors during background version poll
    }
  }

  @override
  void dispose() {
    stopAutoSync();
    super.dispose();
  }

  List<CategoryModel> get categories => _categories;
  List<CategoryModel> get expenseCategories => _categories.where((c) => c.type == 'expense').toList();
  List<CategoryModel> get incomeCategories => _categories.where((c) => c.type == 'income').toList();

  void setCurrentUserId(String userId) {
    _currentUserId = userId;
    checkPendingSync();
  }

  Future<void> checkPendingSync() async {
    final queue = await OfflineSyncService.getQueue(_currentUserId);
    _pendingSyncCount = queue.length;
    notifyListeners();
  }

  bool _isNetworkError(dynamic e) {
    final str = e.toString().toLowerCase();
    return str.contains('socketexception') ||
        str.contains('clientexception') ||
        str.contains('connection refused') ||
        str.contains('failed host lookup') ||
        str.contains('network') ||
        str.contains('xmlhttprequest error') ||
        str.contains('err_connection_refused');
  }

  List<WalletModel> get wallets => _wallets;
  List<TransactionModel> get transactions => _transactions;
  List<SavingModel> get savings => _savings;
  List<DebtModel> get debts => _debts;
  List<DebtReminderModel> get debtReminders => _debtReminders;
  List<Map<String, dynamic>> get familyMembers => _familyMembers;
  FamilyModel? get currentFamily => _currentFamily;
  List<ProjectModel> get projects => _projects;
  Map<String, dynamic> get companyCashflowSummary => _companyCashflowSummary;
  List<Map<String, dynamic>> get companyCashflowEntries => _companyCashflowEntries;
  Map<String, dynamic> get outstandingSummary => _outstandingSummary;
  List<Map<String, dynamic>> get outstandingProjects => _outstandingProjects;
  Map<String, dynamic> get capitalSummary => _capitalSummary;
  List<Map<String, dynamic>> get capitalInvestments => _capitalInvestments;
  Map<String, dynamic> get cashbackSummary => _cashbackSummary;
  List<Map<String, dynamic>> get cashbackDisbursements => _cashbackDisbursements;
  int get pendingCashbackCount => int.tryParse(_cashbackSummary['requested_count']?.toString() ?? '0') ?? 0;

  int get totalBalance => _totalBalance;
  int get totalIncome => _totalIncome;
  int get totalExpense => _totalExpense;
  int get netCashflow => _netCashflow;

  void setViewMode(AppViewMode mode) {
    _currentMode = mode;
    notifyListeners();
    fetchDashboard();
  }

  void toggleFamilyView(bool value) {
    _currentMode = value ? AppViewMode.family : AppViewMode.personal;
    notifyListeners();
    fetchDashboard();
  }

  Future<void> fetchCategories() async {
    try {
      final res = await apiClient.get(ApiConstants.categories);
      if (res is List && res.isNotEmpty) {
        _categories = res.map((c) => CategoryModel.fromJson(c as Map<String, dynamic>)).toList();
        notifyListeners();
      }
    } catch (_) {
      if (_categories.isEmpty) {
        _categories = List.from(defaultCategories);
      }
    }
  }

  Future<void> fetchDashboard({bool silent = false}) async {
    if (!silent) {
      _isLoading = true;
      _errorMessage = null;
      notifyListeners();
    }

    try {
      final queryParams = {
        'familyView': isFamilyView ? 'true' : 'false',
        'companyView': isCompanyView ? 'true' : 'false',
        'viewMode': _currentMode.name,
      };

      // 0. Categories
      try {
        final catData = await apiClient.get(ApiConstants.categories);
        if (catData is List && catData.isNotEmpty) {
          _categories = catData.map((c) => CategoryModel.fromJson(c as Map<String, dynamic>)).toList();
        }
      } catch (_) {}

      // 1. Wallets
      final walletsData = await apiClient.get(ApiConstants.wallets, queryParams: queryParams);
      if (walletsData is List) {
        _wallets = walletsData.map((w) => WalletModel.fromJson(w as Map<String, dynamic>)).toList();
      }

      // 2. Summary
      final summaryData = await apiClient.get(ApiConstants.transactionSummary, queryParams: queryParams);
      if (summaryData is Map<String, dynamic>) {
        _totalBalance = int.tryParse(summaryData['total_balance'].toString()) ?? 0;
        _totalIncome = int.tryParse(summaryData['total_income'].toString()) ?? 0;
        _totalExpense = int.tryParse(summaryData['total_expense'].toString()) ?? 0;
        _netCashflow = int.tryParse(summaryData['net_cashflow'].toString()) ?? 0;
      }

      // 3. Transactions
      final txData = await apiClient.get(ApiConstants.transactions, queryParams: queryParams);
      if (txData is List) {
        _transactions = txData.map((t) => TransactionModel.fromJson(t as Map<String, dynamic>)).toList();
      }

      // 4. Savings
      final savingsData = await apiClient.get(ApiConstants.savings, queryParams: queryParams);
      if (savingsData is List) {
        _savings = savingsData.map((s) => SavingModel.fromJson(s as Map<String, dynamic>)).toList();
      }

      // 5. Debts
      final debtsData = await apiClient.get(ApiConstants.debts, queryParams: queryParams);
      if (debtsData is List) {
        _debts = debtsData.map((d) => DebtModel.fromJson(d as Map<String, dynamic>)).toList();
      }

      // 5b. Debt Reminders (due/overdue)
      dynamic remindersData;
      try {
        remindersData = await apiClient.get(ApiConstants.debtReminders, queryParams: queryParams);
        if (remindersData is List) {
          _debtReminders = remindersData.map((r) => DebtReminderModel.fromJson(r as Map<String, dynamic>)).toList();
        } else {
          _debtReminders = [];
        }
      } catch (_) {
        _debtReminders = [];
      }

      // 6. Family members and family info if family view
      if (isFamilyView) {
        try {
          final famData = await apiClient.get(ApiConstants.familyCurrent);
          if (famData is Map<String, dynamic>) {
            if (famData['family'] != null && famData['family'] is Map<String, dynamic>) {
              _currentFamily = FamilyModel.fromJson(famData['family'] as Map<String, dynamic>);
            } else {
              _currentFamily = null;
            }
            if (famData['members'] is List) {
              _familyMembers = (famData['members'] as List).cast<Map<String, dynamic>>();
            } else {
              _familyMembers = [];
            }
          }
        } catch (_) {
          _currentFamily = null;
          _familyMembers = [];
        }
      } else {
        _familyMembers = [];
        _currentFamily = null;
      }

      // 7. Projects & Reports if company view
      if (isCompanyView) {
        try {
          final compSum = await apiClient.get(ApiConstants.companySummary);
          if (compSum is Map<String, dynamic>) {
            _companySummary = compSum;
          }
        } catch (_) {}
        await fetchProjectsInternal();
        await fetchCompanyReportsInternal();
      } else {
        _projects = [];
        _companyCashflowEntries = [];
        _outstandingProjects = [];
        _capitalInvestments = [];
        _cashbackDisbursements = [];
        _cashbackSummary = {
          'requested_count': 0,
          'requested_amount': 0,
          'disbursed_count': 0,
          'disbursed_amount': 0,
        };
        _companySummary = {
          'cash_balance': 0,
          'total_project_margin': 0,
          'real_balance': 0,
          'total_company_debt': 0,
        };
      }

      // Save complete snapshot to local storage
      await OfflineSyncService.cacheDashboard(_currentUserId, {
        'categories': _categories.map((c) => c.toJson()).toList(),
        'wallets': walletsData,
        'summary': summaryData,
        'transactions': txData,
        'savings': savingsData,
        'debts': debtsData,
        'debtReminders': remindersData,
      });

      _isOffline = false;
      await checkPendingSync();
      _isLoading = false;
      notifyListeners();

      // Trigger automatic background sync of any pending queue
      syncPendingQueue();
    } catch (e) {
      final cached = await OfflineSyncService.getCachedDashboard(_currentUserId);
      if (cached != null) {
        _applyCachedData(cached);
        _isOffline = true;
        _errorMessage = null;
      } else {
        _isOffline = true;
        _errorMessage = e.toString().replaceAll('Exception: ', '');
      }
      _isLoading = false;
      await checkPendingSync();
      notifyListeners();
    }
  }

  void _applyCachedData(Map<String, dynamic> cached) {
    if (cached['categories'] is List && (cached['categories'] as List).isNotEmpty) {
      _categories = (cached['categories'] as List).map((c) => CategoryModel.fromJson(c as Map<String, dynamic>)).toList();
    }
    if (cached['wallets'] is List) {
      _wallets = (cached['wallets'] as List).map((w) => WalletModel.fromJson(w as Map<String, dynamic>)).toList();
    }
    if (cached['summary'] is Map<String, dynamic>) {
      final summaryData = cached['summary'] as Map<String, dynamic>;
      _totalBalance = int.tryParse(summaryData['total_balance'].toString()) ?? 0;
      _totalIncome = int.tryParse(summaryData['total_income'].toString()) ?? 0;
      _totalExpense = int.tryParse(summaryData['total_expense'].toString()) ?? 0;
      _netCashflow = int.tryParse(summaryData['net_cashflow'].toString()) ?? 0;
    }
    if (cached['transactions'] is List) {
      _transactions = (cached['transactions'] as List).map((t) => TransactionModel.fromJson(t as Map<String, dynamic>)).toList();
    }
    if (cached['savings'] is List) {
      _savings = (cached['savings'] as List).map((s) => SavingModel.fromJson(s as Map<String, dynamic>)).toList();
    }
    if (cached['debts'] is List) {
      _debts = (cached['debts'] as List).map((d) => DebtModel.fromJson(d as Map<String, dynamic>)).toList();
    }
    if (cached['debtReminders'] is List) {
      _debtReminders = (cached['debtReminders'] as List).map((r) => DebtReminderModel.fromJson(r as Map<String, dynamic>)).toList();
    }
  }

  Future<void> fetchProjectsInternal() async {
    try {
      final res = await apiClient.get(ApiConstants.projects);
      if (res is List) {
        _projects = res.map((p) => ProjectModel.fromJson(p as Map<String, dynamic>)).toList();
      }
    } catch (_) {
      _projects = [];
    }
    try {
      final clientsRes = await apiClient.get(ApiConstants.companyClients);
      if (clientsRes is List) {
        _companyClients = clientsRes.cast<Map<String, dynamic>>();
      }
    } catch (_) {}
  }

  Future<void> fetchProjects() async {
    await fetchProjectsInternal();
    await fetchCompanyReportsInternal();
    notifyListeners();
  }

  Future<void> fetchCompanyReportsInternal() async {
    try {
      final results = await Future.wait<dynamic>([
        apiClient.get(ApiConstants.companyCashflowLedger),
        apiClient.get(ApiConstants.companyOutstandingProjects),
        apiClient.get(ApiConstants.companyCapitalInvestments),
        apiClient.get(ApiConstants.companyCashbackDisbursements).catchError((_) => null),
      ]);
      if (results[0] is Map<String, dynamic>) {
        final cash = results[0] as Map<String, dynamic>;
        _companyCashflowSummary = (cash['summary'] as Map<String, dynamic>?) ?? _companyCashflowSummary;
        _companyCashflowEntries = ((cash['entries'] as List<dynamic>?) ?? []).cast<Map<String, dynamic>>();
      }
      if (results[1] is Map<String, dynamic>) {
        final out = results[1] as Map<String, dynamic>;
        _outstandingSummary = (out['summary'] as Map<String, dynamic>?) ?? _outstandingSummary;
        _outstandingProjects = ((out['items'] as List<dynamic>?) ?? []).cast<Map<String, dynamic>>();
      }
      if (results[2] is Map<String, dynamic>) {
        final cap = results[2] as Map<String, dynamic>;
        _capitalSummary = (cap['summary'] as Map<String, dynamic>?) ?? _capitalSummary;
        _capitalInvestments = ((cap['items'] as List<dynamic>?) ?? []).cast<Map<String, dynamic>>();
      }
      if (results[3] is Map<String, dynamic>) {
        final cb = results[3] as Map<String, dynamic>;
        _cashbackSummary = (cb['summary'] as Map<String, dynamic>?) ?? _cashbackSummary;
        _cashbackDisbursements = ((cb['items'] as List<dynamic>?) ?? []).cast<Map<String, dynamic>>();
      }
    } catch (_) {}
  }

  Future<bool> createProject({
    required String name,
    String? description,
    int targetBudget = 0,
    String? startDate,
    String? endDate,
    String? invoiceNumber,
    String? invoicePdfUrl,
    int? clientUserId,
    double clientCashbackPercent = 0,
    int jobValue = 0,
    int billingAmount = 0,
    double feeManagementPercent = 0,
    int feeManagement = 0,
    double ppnPercent = 0,
    int ppnAmount = 0,
    double pphPercent = 0,
    int pphAmount = 0,
    String paymentStatus = 'unpaid',
  }) async {
    try {
      await apiClient.post(ApiConstants.projects, body: {
        'name': name.trim(),
        'description': description?.trim(),
        'target_budget': targetBudget,
        'start_date': startDate,
        'end_date': endDate,
        'invoice_number': invoiceNumber?.trim(),
        if (invoicePdfUrl != null && invoicePdfUrl.isNotEmpty) 'invoice_pdf_url': invoicePdfUrl,
        if (clientUserId != null) 'client_user_id': clientUserId,
        'client_cashback_percent': clientCashbackPercent,
        'job_value': jobValue,
        'billing_amount': billingAmount,
        'fee_management_percent': feeManagementPercent,
        'fee_management': feeManagement,
        'ppn_percent': ppnPercent,
        'ppn_amount': ppnAmount,
        'pph_percent': pphPercent,
        'pph_amount': pphAmount,
        'payment_status': paymentStatus,
      });
      await fetchProjects();
      return true;
    } catch (e) {
      _errorMessage = e.toString().replaceAll('Exception: ', '');
      notifyListeners();
      return false;
    }
  }

  Future<bool> updateProject(int projectId, Map<String, dynamic> data) async {
    try {
      await apiClient.put(ApiConstants.projectUpdate(projectId), body: data);
      await fetchProjects();
      return true;
    } catch (e) {
      _errorMessage = e.toString().replaceAll('Exception: ', '');
      notifyListeners();
      return false;
    }
  }

  Future<bool> updateProjectPaymentStatus(int projectId, String paymentStatus) async {
    try {
      await apiClient.patch(ApiConstants.projectPaymentStatus(projectId), body: {
        'payment_status': paymentStatus,
      });
      await fetchProjects();
      return true;
    } catch (e) {
      _errorMessage = e.toString().replaceAll('Exception: ', '');
      notifyListeners();
      return false;
    }
  }

  Future<bool> recordProjectTransaction({
    required int projectId,
    required int walletId,
    int? categoryId,
    required String type,
    required int amount,
    String? notes,
    String? receiptUrl,
    bool? isClientVisible,
  }) async {
    try {
      await apiClient.post(ApiConstants.projectTransaction(projectId), body: {
        'wallet_id': walletId,
        'category_id': categoryId,
        'type': type,
        'amount': amount,
        'notes': notes,
        if (receiptUrl != null) 'receipt_url': receiptUrl,
        if (isClientVisible != null) 'is_client_visible': isClientVisible,
      });
      await fetchDashboard();
      return true;
    } catch (e) {
      _errorMessage = e.toString().replaceAll('Exception: ', '');
      notifyListeners();
      return false;
    }
  }

  Future<Map<String, dynamic>?> getProjectDetails(int projectId) async {
    try {
      final res = await apiClient.get(ApiConstants.projectDetail(projectId));
      if (res is Map<String, dynamic>) {
        return res;
      }
      return null;
    } catch (e) {
      _errorMessage = e.toString().replaceAll('Exception: ', '');
      notifyListeners();
      return null;
    }
  }

  Future<bool> updateProjectStatus(int projectId, String status) async {
    try {
      await apiClient.patch(ApiConstants.projectStatus(projectId), body: {
        'status': status,
      });
      await fetchProjects();
      return true;
    } catch (e) {
      _errorMessage = e.toString().replaceAll('Exception: ', '');
      notifyListeners();
      return false;
    }
  }

  Future<Map<String, dynamic>?> createCompanyClient({
    required String name,
    required String email,
    required String password,
  }) async {
    try {
      final res = await apiClient.post(ApiConstants.companyClients, body: {
        'name': name.trim(),
        'email': email.trim(),
        'password': password,
      });
      await fetchProjectsInternal();
      notifyListeners();
      return res is Map<String, dynamic> ? res : null;
    } catch (e) {
      _errorMessage = e.toString().replaceAll('Exception: ', '');
      notifyListeners();
      return null;
    }
  }

  Future<bool> addProjectDocument(int projectId, Map<String, dynamic> body) async {
    try {
      await apiClient.post(ApiConstants.projectDocuments(projectId), body: body);
      return true;
    } catch (e) {
      _errorMessage = e.toString().replaceAll('Exception: ', '');
      notifyListeners();
      return false;
    }
  }

  Future<bool> deleteProjectDocument(int projectId, int docId) async {
    try {
      await apiClient.delete(ApiConstants.projectDocumentDelete(projectId, docId));
      return true;
    } catch (e) {
      _errorMessage = e.toString().replaceAll('Exception: ', '');
      notifyListeners();
      return false;
    }
  }

  Future<bool> approvePaymentClaim(int projectId, int claimId, {int? walletId, bool markPaid = false}) async {
    try {
      await apiClient.post(ApiConstants.projectClaimApprove(projectId, claimId), body: {
        if (walletId != null) 'wallet_id': walletId,
        'mark_paid': markPaid,
      });
      await fetchDashboard();
      return true;
    } catch (e) {
      _errorMessage = e.toString().replaceAll('Exception: ', '');
      notifyListeners();
      return false;
    }
  }

  Future<bool> rejectPaymentClaim(int projectId, int claimId, {String reason = ''}) async {
    try {
      await apiClient.post(ApiConstants.projectClaimReject(projectId, claimId), body: {
        'review_notes': reason,
      });
      return true;
    } catch (e) {
      _errorMessage = e.toString().replaceAll('Exception: ', '');
      notifyListeners();
      return false;
    }
  }

  Future<bool> approveCompanyCashback({
    List<int>? disbursementIds,
    String? batchRef,
    int? projectId,
    int? disbursementId,
    int? walletId,
    String? transferDate,
    String? proofUrl,
    String reviewNotes = '',
  }) async {
    try {
      await apiClient.post(ApiConstants.companyCashbackApprove, body: {
        if (disbursementIds != null && disbursementIds.isNotEmpty) 'disbursement_ids': disbursementIds,
        if (batchRef != null && batchRef.isNotEmpty) 'batch_ref': batchRef,
        if (projectId != null) 'project_id': projectId,
        if (disbursementId != null) 'disbursement_id': disbursementId,
        if (walletId != null) 'wallet_id': walletId,
        if (transferDate != null && transferDate.isNotEmpty) 'transfer_date': transferDate,
        if (proofUrl != null && proofUrl.isNotEmpty) 'proof_url': proofUrl,
        if (reviewNotes.trim().isNotEmpty) 'review_notes': reviewNotes.trim(),
      });
      await fetchDashboard();
      return true;
    } catch (e) {
      _errorMessage = e.toString().replaceAll('Exception: ', '');
      notifyListeners();
      return false;
    }
  }

  Future<bool> rejectCompanyCashback({
    List<int>? disbursementIds,
    String? batchRef,
    int? projectId,
    int? disbursementId,
    String reason = '',
  }) async {
    try {
      await apiClient.post(ApiConstants.companyCashbackReject, body: {
        if (disbursementIds != null && disbursementIds.isNotEmpty) 'disbursement_ids': disbursementIds,
        if (batchRef != null && batchRef.isNotEmpty) 'batch_ref': batchRef,
        if (projectId != null) 'project_id': projectId,
        if (disbursementId != null) 'disbursement_id': disbursementId,
        'review_notes': reason.trim().isNotEmpty ? reason.trim() : 'Ditolak oleh tim keuangan',
      });
      await fetchDashboard();
      return true;
    } catch (e) {
      _errorMessage = e.toString().replaceAll('Exception: ', '');
      notifyListeners();
      return false;
    }
  }

  Future<bool> addIncome({
    required int walletId,
    required int amount,
    required String date,
    String notes = '',
    bool isFamily = false,
    bool isCompany = false,
    int? categoryId,
    String? receiptUrl,
  }) async {
    final idempotencyKey = OfflineSyncService.generateIdempotencyKey();
    final body = {
      'wallet_id': walletId,
      'category_id': categoryId,
      'amount': amount,
      'date': date,
      'notes': notes,
      'isFamily': isFamily,
      'isCompany': isCompany,
      'scope': isCompany ? 'company' : (isFamily ? 'family' : 'personal'),
      if (receiptUrl != null) 'receipt_url': receiptUrl,
      'idempotency_key': idempotencyKey,
    };

    if (!_isOffline) {
      try {
        await apiClient.post(ApiConstants.transactionIncome, body: body);
        await fetchDashboard();
        return true;
      } catch (e) {
        if (!_isNetworkError(e)) {
          _errorMessage = e.toString().replaceAll('Exception: ', '');
          notifyListeners();
          return false;
        }
      }
    }

    // Offline optimistic handling
    final item = OfflineSyncItem(
      id: 'tx_${DateTime.now().millisecondsSinceEpoch}',
      endpoint: ApiConstants.transactionIncome,
      method: 'POST',
      body: body,
      idempotencyKey: idempotencyKey,
      timestamp: DateTime.now(),
      description: 'Pemasukan Rp $amount',
    );
    await OfflineSyncService.enqueue(_currentUserId, item);

    // Optimistic UI updates
    _wallets = _wallets.map((w) => w.id == walletId ? w.copyWith(balance: w.balance + amount) : w).toList();
    _totalBalance += amount;
    _totalIncome += amount;
    _netCashflow = _totalIncome - _totalExpense;

    CategoryModel? cat;
    if (categoryId != null) {
      final matches = _categories.where((c) => c.id == categoryId);
      if (matches.isNotEmpty) cat = matches.first;
    }

    final optTx = TransactionModel(
      id: DateTime.now().millisecondsSinceEpoch,
      userId: int.tryParse(_currentUserId) ?? 1,
      familyId: isFamily ? _currentFamily?.id : null,
      walletId: walletId,
      categoryId: categoryId,
      categoryName: cat?.name,
      categoryColor: cat?.color,
      categoryIcon: cat?.icon,
      type: 'income',
      amount: amount,
      transactionDate: date,
      notes: notes.isNotEmpty ? '$notes (Offline)' : '(Offline)',
      scope: isCompany ? 'company' : (isFamily ? 'family' : 'personal'),
    );
    _transactions = [optTx, ..._transactions];

    _isOffline = true;
    await checkPendingSync();
    notifyListeners();
    return true;
  }

  Future<bool> addExpense({
    required int walletId,
    required int amount,
    required String date,
    String notes = '',
    bool isFamily = false,
    bool isCompany = false,
    int? categoryId,
    String? receiptUrl,
  }) async {
    final idempotencyKey = OfflineSyncService.generateIdempotencyKey();
    final body = {
      'wallet_id': walletId,
      'category_id': categoryId,
      'amount': amount,
      'date': date,
      'notes': notes,
      'isFamily': isFamily,
      'isCompany': isCompany,
      'scope': isCompany ? 'company' : (isFamily ? 'family' : 'personal'),
      if (receiptUrl != null) 'receipt_url': receiptUrl,
      'idempotency_key': idempotencyKey,
    };

    if (!_isOffline) {
      try {
        await apiClient.post(ApiConstants.transactionExpense, body: body);
        await fetchDashboard();
        return true;
      } catch (e) {
        if (!_isNetworkError(e)) {
          _errorMessage = e.toString().replaceAll('Exception: ', '');
          notifyListeners();
          return false;
        }
      }
    }

    // Offline optimistic handling
    final item = OfflineSyncItem(
      id: 'tx_${DateTime.now().millisecondsSinceEpoch}',
      endpoint: ApiConstants.transactionExpense,
      method: 'POST',
      body: body,
      idempotencyKey: idempotencyKey,
      timestamp: DateTime.now(),
      description: 'Pengeluaran Rp $amount',
    );
    await OfflineSyncService.enqueue(_currentUserId, item);

    // Optimistic UI updates
    _wallets = _wallets.map((w) => w.id == walletId ? w.copyWith(balance: w.balance - amount) : w).toList();
    _totalBalance -= amount;
    _totalExpense += amount;
    _netCashflow = _totalIncome - _totalExpense;

    CategoryModel? cat;
    if (categoryId != null) {
      final matches = _categories.where((c) => c.id == categoryId);
      if (matches.isNotEmpty) cat = matches.first;
    }

    final optTx = TransactionModel(
      id: DateTime.now().millisecondsSinceEpoch,
      userId: int.tryParse(_currentUserId) ?? 1,
      familyId: isFamily ? _currentFamily?.id : null,
      walletId: walletId,
      categoryId: categoryId,
      categoryName: cat?.name,
      categoryColor: cat?.color,
      categoryIcon: cat?.icon,
      type: 'expense',
      amount: amount,
      transactionDate: date,
      notes: notes.isNotEmpty ? '$notes (Offline)' : '(Offline)',
      scope: isCompany ? 'company' : (isFamily ? 'family' : 'personal'),
    );
    _transactions = [optTx, ..._transactions];

    _isOffline = true;
    await checkPendingSync();
    notifyListeners();
    return true;
  }

  Future<bool> depositToSaving({required int walletId, required int savingId, required int amount, String notes = ''}) async {
    final idempotencyKey = OfflineSyncService.generateIdempotencyKey();
    final body = {
      'wallet_id': walletId,
      'saving_id': savingId,
      'amount': amount,
      'notes': notes,
      'idempotency_key': idempotencyKey,
    };

    if (!_isOffline) {
      try {
        await apiClient.post(ApiConstants.savingsDeposit, body: body);
        await fetchDashboard();
        return true;
      } catch (e) {
        if (!_isNetworkError(e)) {
          _errorMessage = e.toString().replaceAll('Exception: ', '');
          notifyListeners();
          return false;
        }
      }
    }

    // Offline optimistic handling
    final item = OfflineSyncItem(
      id: 'sav_${DateTime.now().millisecondsSinceEpoch}',
      endpoint: ApiConstants.savingsDeposit,
      method: 'POST',
      body: body,
      idempotencyKey: idempotencyKey,
      timestamp: DateTime.now(),
      description: 'Nabung Rp $amount',
    );
    await OfflineSyncService.enqueue(_currentUserId, item);

    _wallets = _wallets.map((w) => w.id == walletId ? w.copyWith(balance: w.balance - amount) : w).toList();
    _savings = _savings.map((s) => s.id == savingId ? SavingModel(
      id: s.id,
      userId: s.userId,
      familyId: s.familyId,
      goalName: s.goalName,
      targetAmount: s.targetAmount,
      currentAmount: s.currentAmount + amount,
      targetDate: s.targetDate,
      scope: s.scope,
      status: (s.currentAmount + amount) >= s.targetAmount ? 'completed' : 'active',
      progressPercentage: s.targetAmount > 0 ? (((s.currentAmount + amount) / s.targetAmount) * 100).round() : 0,
      contributors: s.contributors,
    ) : s).toList();

    _isOffline = true;
    await checkPendingSync();
    notifyListeners();
    return true;
  }

  Future<bool> createSavingGoal({
    required String goalName,
    required int targetAmount,
    String? targetDate,
    String scope = 'personal',
  }) async {
    try {
      await apiClient.post(ApiConstants.savingsGoals, body: {
        'goal_name': goalName,
        'target_amount': targetAmount,
        'target_date': targetDate,
        'scope': scope,
      });
      await fetchDashboard();
      return true;
    } catch (e) {
      _errorMessage = e.toString().replaceAll('Exception: ', '');
      notifyListeners();
      return false;
    }
  }

  Future<bool> createDebt({
    required String type,
    required String personName,
    required int amount,
    required String dueDate,
    String notes = '',
    String scope = 'personal',
    int installmentsCount = 1,
    String? invoiceDate,
    int? principalAmount,
    int interestAmount = 0,
    int? walletId,
    String? receiptUrl,
  }) async {
    final idempotencyKey = OfflineSyncService.generateIdempotencyKey();
    final body = {
      'type': type,
      'person_name': personName,
      'amount': amount,
      if (principalAmount != null) 'principal_amount': principalAmount,
      'interest_amount': interestAmount,
      if (walletId != null) 'wallet_id': walletId,
      if (receiptUrl != null) 'receipt_url': receiptUrl,
      'due_date': dueDate,
      'notes': notes,
      'scope': scope,
      'installments_count': installmentsCount,
      if (invoiceDate != null && invoiceDate.isNotEmpty) 'invoice_date': invoiceDate,
      'idempotency_key': idempotencyKey,
    };

    if (!_isOffline) {
      try {
        await apiClient.post(ApiConstants.debts, body: body);
        await fetchDashboard();
        return true;
      } catch (e) {
        if (!_isNetworkError(e)) {
          _errorMessage = e.toString().replaceAll('Exception: ', '');
          notifyListeners();
          return false;
        }
      }
    }

    // Offline optimistic handling
    final item = OfflineSyncItem(
      id: 'debt_${DateTime.now().millisecondsSinceEpoch}',
      endpoint: ApiConstants.debts,
      method: 'POST',
      body: body,
      idempotencyKey: idempotencyKey,
      timestamp: DateTime.now(),
      description: 'Hutang/Piutang $personName Rp $amount',
    );
    await OfflineSyncService.enqueue(_currentUserId, item);

    final optDebt = DebtModel(
      id: DateTime.now().millisecondsSinceEpoch,
      userId: int.tryParse(_currentUserId) ?? 1,
      type: type,
      personName: personName,
      totalAmount: amount,
      remainingAmount: amount,
      installmentsCount: installmentsCount,
      dueDate: dueDate,
      status: 'unpaid',
      computedStatus: 'unpaid',
      scope: scope,
      notes: notes.isNotEmpty ? '$notes (Offline)' : '(Offline)',
    );
    _debts = [optDebt, ..._debts];

    _isOffline = true;
    await checkPendingSync();
    notifyListeners();
    return true;
  }

  Future<int> syncPendingQueue() async {
    if (_isSyncing) return 0;
    _isSyncing = true;
    notifyListeners();

    int syncedCount = 0;
    try {
      final queue = await OfflineSyncService.getQueue(_currentUserId);
      if (queue.isEmpty) {
        _pendingSyncCount = 0;
        _isSyncing = false;
        notifyListeners();
        return 0;
      }

      for (final item in queue) {
        try {
          if (item.method == 'POST') {
            await apiClient.post(item.endpoint, body: item.body);
          } else if (item.method == 'PATCH') {
            await apiClient.patch(item.endpoint, body: item.body);
          }
          await OfflineSyncService.remove(_currentUserId, item.id);
          syncedCount++;
        } catch (itemErr) {
          if (_isNetworkError(itemErr)) {
            // Still offline, halt replay
            break;
          } else {
            // Already processed or invalid, remove to prevent queue blockage
            await OfflineSyncService.remove(_currentUserId, item.id);
            syncedCount++;
          }
        }
      }

      final remaining = await OfflineSyncService.getQueue(_currentUserId);
      _pendingSyncCount = remaining.length;
      if (syncedCount > 0) {
        _isOffline = false;
        await fetchDashboard();
      }
    } catch (_) {}

    _isSyncing = false;
    notifyListeners();
    return syncedCount;
  }

  Future<bool> payDebt({required int debtId, required int walletId, required int amount, String notes = '', String? receiptUrl}) async {
    try {
      await apiClient.post(ApiConstants.debtPay(debtId), body: {
        'wallet_id': walletId,
        'amount': amount,
        'notes': notes,
        if (receiptUrl != null) 'receipt_url': receiptUrl,
      });
      await fetchDashboard();
      return true;
    } catch (e) {
      _errorMessage = e.toString().replaceAll('Exception: ', '');
      notifyListeners();
      return false;
    }
  }

  Future<bool> deleteTransaction(int transactionId) async {
    try {
      await apiClient.delete(ApiConstants.transactionDelete(transactionId));
      await fetchDashboard();
      return true;
    } catch (e) {
      _errorMessage = e.toString().replaceAll('Exception: ', '');
      notifyListeners();
      return false;
    }
  }

  Future<bool> updateTransaction(int transactionId, Map<String, dynamic> body) async {
    try {
      await apiClient.put(ApiConstants.transactionUpdate(transactionId), body: body);
      await fetchDashboard();
      return true;
    } catch (e) {
      _errorMessage = e.toString().replaceAll('Exception: ', '');
      notifyListeners();
      return false;
    }
  }

  Future<bool> updateDebt(int debtId, Map<String, dynamic> body) async {
    try {
      await apiClient.put(ApiConstants.debtUpdate(debtId), body: body);
      await fetchDashboard();
      return true;
    } catch (e) {
      _errorMessage = e.toString().replaceAll('Exception: ', '');
      notifyListeners();
      return false;
    }
  }

  Future<bool> deleteDebt(int debtId) async {
    try {
      await apiClient.delete(ApiConstants.debtDelete(debtId));
      await fetchDashboard();
      return true;
    } catch (e) {
      _errorMessage = e.toString().replaceAll('Exception: ', '');
      notifyListeners();
      return false;
    }
  }

  Future<Map<String, dynamic>?> getMemberFinancialSummary(int memberId) async {
    try {
      final res = await apiClient.get(ApiConstants.familyMemberSummary(memberId));
      if (res is Map<String, dynamic>) {
        return res;
      }
      return null;
    } catch (e) {
      _errorMessage = e.toString().replaceAll('Exception: ', '');
      notifyListeners();
      return null;
    }
  }
}
