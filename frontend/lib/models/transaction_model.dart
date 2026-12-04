import '../core/utils/wib_date_utils.dart';

class TransactionModel {
  final int id;
  final int userId;
  final int? familyId;
  final int walletId;
  final int? categoryId;
  final String? categoryName;
  final String? categoryColor;
  final String? categoryIcon;
  final String type; // 'income', 'expense', 'transfer', 'saving_deposit', 'debt_payment'
  final int amount;
  final String transactionDate;
  final String? createdAt;
  final String? notes;
  final String? receiptUrl;
  final int? destinationWalletId;
  final int? destinationSavingId;
  final int? debtId;
  final int? companyId;
  final int? projectId;
  final String? projectName;
  final String scope;
  final String? userName;

  const TransactionModel({
    required this.id,
    required this.userId,
    this.familyId,
    required this.walletId,
    this.categoryId,
    this.categoryName,
    this.categoryColor,
    this.categoryIcon,
    required this.type,
    required this.amount,
    required this.transactionDate,
    this.createdAt,
    this.notes,
    this.receiptUrl,
    this.destinationWalletId,
    this.destinationSavingId,
    this.debtId,
    this.companyId,
    this.projectId,
    this.projectName,
    required this.scope,
    this.userName,
  });

  factory TransactionModel.fromJson(Map<String, dynamic> json) {
    return TransactionModel(
      id: json['id'] as int,
      userId: json['user_id'] as int,
      familyId: json['family_id'] != null ? json['family_id'] as int : null,
      walletId: json['wallet_id'] as int,
      categoryId: json['category_id'] != null ? json['category_id'] as int : null,
      categoryName: json['category_name'] as String?,
      categoryColor: json['category_color'] as String?,
      categoryIcon: json['category_icon'] as String?,
      type: json['type'] as String,
      amount: int.tryParse(json['amount'].toString()) ?? 0,
      transactionDate: WibDateUtils.extractDate(json['transaction_date']),
      createdAt: json['created_at']?.toString(),
      notes: json['notes'] as String?,
      receiptUrl: json['receipt_url'] as String?,
      destinationWalletId: json['destination_wallet_id'] != null ? json['destination_wallet_id'] as int : null,
      destinationSavingId: json['destination_saving_id'] != null ? json['destination_saving_id'] as int : null,
      debtId: json['debt_id'] != null ? json['debt_id'] as int : null,
      companyId: json['company_id'] != null ? json['company_id'] as int : null,
      projectId: json['project_id'] != null ? json['project_id'] as int : null,
      projectName: json['project_name'] as String?,
      scope: (json['scope'] as String?) ?? 'personal',
      userName: json['user_name'] as String?,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'user_id': userId,
      'family_id': familyId,
      'wallet_id': walletId,
      'category_id': categoryId,
      'category_name': categoryName,
      'category_color': categoryColor,
      'category_icon': categoryIcon,
      'type': type,
      'amount': amount,
      'transaction_date': transactionDate,
      'created_at': createdAt,
      'notes': notes,
      'receipt_url': receiptUrl,
      'destination_wallet_id': destinationWalletId,
      'destination_saving_id': destinationSavingId,
      'debt_id': debtId,
      'company_id': companyId,
      'project_id': projectId,
      'project_name': projectName,
      'scope': scope,
      'user_name': userName,
    };
  }
}
