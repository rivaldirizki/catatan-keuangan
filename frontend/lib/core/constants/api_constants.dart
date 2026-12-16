class ApiConstants {
  // Production Backend URL (bcknd.linc-indo.com)
  static const String baseUrl = 'https://bcknd.linc-indo.com/api/v1';
  static const String emulatorBaseUrl = 'https://bcknd.linc-indo.com/api/v1';

  // Auth
  static const String register = '/auth/register';
  static const String login = '/auth/login';
  static const String me = '/auth/me';

  // Family
  static const String familyCreate = '/family/create';
  static const String familyJoin = '/family/join';
  static const String familyMembers = '/family/members';
  static const String familyCurrent = '/family/current';
  static String familyMemberSummary(int id) => '/family/members/$id/summary';

  // Company
  static const String companyCreate = '/company/create';
  static const String companyJoin = '/company/join';
  static const String companyMembers = '/company/members';
  static const String companyCurrent = '/company/current';
  static const String companyClients = '/company/clients';
  static const String companySummary = '/company/summary';
  static const String companyCashflowLedger = '/company/cashflow-ledger';
  static const String companyOutstandingProjects = '/company/outstanding-projects';
  static const String companyCapitalInvestments = '/company/capital-investments';
  static const String companyCashbackDisbursements = '/company/cashback-disbursements';
  static const String companyCashbackApprove = '/company/cashback-disbursements/approve';
  static const String companyCashbackReject = '/company/cashback-disbursements/reject';
  static const String syncVersion = '/sync/version';
  static const String uploadReceipt = '/uploads/receipt';
  static const String uploadInvoice = '/uploads/invoice';
  static const String uploadProjectDocument = '/uploads/project-document';

  // Projects
  static const String projects = '/projects';
  static String projectDetail(int id) => '/projects/$id';
  static String projectUpdate(int id) => '/projects/$id';
  static String projectTransaction(int id) => '/projects/$id/transaction';
  static String projectStatus(int id) => '/projects/$id/status';
  static String projectPaymentStatus(int id) => '/projects/$id/payment-status';
  static String projectDocuments(int id) => '/projects/$id/documents';
  static String projectDocumentDelete(int id, int docId) => '/projects/$id/documents/$docId';
  static String projectClaimApprove(int id, int claimId) => '/projects/$id/payment-claims/$claimId/approve';
  static String projectClaimReject(int id, int claimId) => '/projects/$id/payment-claims/$claimId/reject';

  // Wallets & Transactions
  static const String wallets = '/wallets';
  static const String transactions = '/transactions';
  static const String transactionSummary = '/transactions/summary';
  static const String transactionIncome = '/transactions/income';
  static const String transactionExpense = '/transactions/expense';
  static String transactionDelete(int id) => '/transactions/$id';
  static String transactionUpdate(int id) => '/transactions/$id';

  // Categories
  static const String categories = '/categories';

  // Savings Vault
  static const String savings = '/savings';
  static const String savingsGoals = '/savings/goals';
  static const String savingsDeposit = '/savings/deposit';
  static const String savingsWithdraw = '/savings/withdraw';

  // Debts & Due Dates
  static const String debts = '/debts';
  static const String debtReminders = '/debts/reminders';
  static String debtPay(int id) => '/debts/$id/pay';
  static String debtUpdate(int id) => '/debts/$id';
  static String debtDelete(int id) => '/debts/$id';

  // Chat
  static const String userDeviceToken = '/users/device-token';
  static const String chatMyCode = '/chat/my-code';
  static const String chatRooms = '/chat/rooms';
  static const String chatInvitations = '/chat/invitations';
  static const String chatDirectInvite = '/chat/direct/invite';
  static String chatInvitationAccept(int id) => '/chat/invitations/$id/accept';
  static String chatInvitationReject(int id) => '/chat/invitations/$id/reject';
  static String chatRoomMessages(int id) => '/chat/rooms/$id/messages';
  static String chatRoomRead(int id) => '/chat/rooms/$id/read';
  static const String chatUpload = '/chat/upload';
  static String chatMessageDelete(int id) => '/chat/messages/$id';

  // Admin
  static const String adminDashboard = '/admin/dashboard';
}
