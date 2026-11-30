class PoPaymentModel {
  final int id;
  final int poId;
  final String? paymentGroupId;
  final int coaId;
  final String? coaCode;
  final String? coaName;
  final int amount;
  final String paymentDate;
  final String? referenceNo;
  final String? notes;

  const PoPaymentModel({
    required this.id,
    required this.poId,
    this.paymentGroupId,
    required this.coaId,
    this.coaCode,
    this.coaName,
    required this.amount,
    required this.paymentDate,
    this.referenceNo,
    this.notes,
  });

  factory PoPaymentModel.fromJson(Map<String, dynamic> json) {
    return PoPaymentModel(
      id: json['id'] as int,
      poId: int.tryParse(json['po_id']?.toString() ?? '0') ?? 0,
      paymentGroupId: json['payment_group_id']?.toString(),
      coaId: int.tryParse(json['coa_id']?.toString() ?? '0') ?? 0,
      coaCode: json['coa_code']?.toString(),
      coaName: json['coa_name']?.toString(),
      amount: int.tryParse(json['amount']?.toString() ?? '0') ?? 0,
      paymentDate: (json['payment_date'] ?? '').toString().split('T')[0],
      referenceNo: json['reference_no']?.toString(),
      notes: json['notes']?.toString(),
    );
  }
}

class PurchaseOrderModel {
  final int id;
  final int companyId;
  final int? projectId;
  final String? projectName;
  final String poNumber;
  final String vendorName;
  final String? description;
  final String issueDate;
  final String? dueDate;
  final int totalAmount;
  final int paidAmount;
  final int remainingAmount;
  final String paymentStatus; // 'unpaid', 'partial', 'paid'
  final List<PoPaymentModel> payments;

  const PurchaseOrderModel({
    required this.id,
    required this.companyId,
    this.projectId,
    this.projectName,
    required this.poNumber,
    required this.vendorName,
    this.description,
    required this.issueDate,
    this.dueDate,
    required this.totalAmount,
    required this.paidAmount,
    required this.remainingAmount,
    required this.paymentStatus,
    this.payments = const [],
  });

  factory PurchaseOrderModel.fromJson(Map<String, dynamic> json) {
    final total = int.tryParse(json['total_amount']?.toString() ?? '0') ?? 0;
    final paid = int.tryParse(json['paid_amount']?.toString() ?? '0') ?? 0;
    final rem = json['remaining_amount'] != null
        ? (int.tryParse(json['remaining_amount'].toString()) ?? 0)
        : (total - paid).clamp(0, total);
    final rawPayments = (json['payments'] as List<dynamic>?) ?? [];

    return PurchaseOrderModel(
      id: json['id'] as int,
      companyId: int.tryParse(json['company_id']?.toString() ?? '0') ?? 0,
      projectId: json['project_id'] != null ? int.tryParse(json['project_id'].toString()) : null,
      projectName: json['project_name']?.toString(),
      poNumber: (json['po_number'] ?? '').toString(),
      vendorName: (json['vendor_name'] ?? '').toString(),
      description: json['description']?.toString(),
      issueDate: (json['issue_date'] ?? '').toString().split('T')[0],
      dueDate: json['due_date'] != null ? json['due_date'].toString().split('T')[0] : null,
      totalAmount: total,
      paidAmount: paid,
      remainingAmount: rem,
      paymentStatus: (json['payment_status'] ?? 'unpaid').toString(),
      payments: rawPayments.map((p) => PoPaymentModel.fromJson(p as Map<String, dynamic>)).toList(),
    );
  }
}
