class CoaAccountModel {
  final int id;
  final int companyId;
  final String code;
  final String name;
  final String accountType;
  final bool isPaymentAccount;
  final int? walletId;
  final bool isActive;

  const CoaAccountModel({
    required this.id,
    required this.companyId,
    required this.code,
    required this.name,
    required this.accountType,
    required this.isPaymentAccount,
    this.walletId,
    this.isActive = true,
  });

  String get displayName => '$code - $name';

  factory CoaAccountModel.fromJson(Map<String, dynamic> json) {
    return CoaAccountModel(
      id: json['id'] as int,
      companyId: json['company_id'] as int,
      code: json['code'].toString(),
      name: json['name'].toString(),
      accountType: (json['account_type'] ?? 'asset').toString(),
      isPaymentAccount: json['is_payment_account'] == true || json['is_payment_account'] == 1,
      walletId: json['wallet_id'] != null ? int.tryParse(json['wallet_id'].toString()) : null,
      isActive: json['is_active'] == null || json['is_active'] == true || json['is_active'] == 1,
    );
  }
}
