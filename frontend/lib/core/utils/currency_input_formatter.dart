import 'package:flutter/services.dart';

/// Formats numeric input with Indonesian thousand separators (`.`),
/// e.g. `1000` -> `1.000`, `1000000` -> `1.000.000`, while preserving cursor position.
class ThousandsSeparatorInputFormatter extends TextInputFormatter {
  static String formatDigits(String input) {
    final digits = input.replaceAll(RegExp(r'[^0-9]'), '');
    if (digits.isEmpty) return '';
    final normalized = digits.replaceFirst(RegExp(r'^0+(?=\d)'), '');
    return normalized.replaceAllMapped(
      RegExp(r'\B(?=(\d{3})+(?!\d))'),
      (match) => '.',
    );
  }

  @override
  TextEditingValue formatEditUpdate(
    TextEditingValue oldValue,
    TextEditingValue newValue,
  ) {
    final rawText = newValue.text;
    if (rawText.isEmpty) {
      return const TextEditingValue(text: '');
    }

    // Count how many digits appear before the new cursor position
    final clampedOffset = newValue.selection.end.clamp(0, rawText.length);
    final digitsBeforeCursor = rawText
        .substring(0, clampedOffset)
        .replaceAll(RegExp(r'[^0-9]'), '')
        .length;

    final formatted = formatDigits(rawText);
    if (formatted.isEmpty) {
      return const TextEditingValue(text: '');
    }

    // Find cursor offset in formatted string corresponding to `digitsBeforeCursor`
    int targetOffset = 0;
    int seenDigits = 0;
    while (targetOffset < formatted.length && seenDigits < digitsBeforeCursor) {
      if (formatted[targetOffset] != '.') {
        seenDigits++;
      }
      targetOffset++;
    }

    return TextEditingValue(
      text: formatted,
      selection: TextSelection.collapsed(offset: targetOffset),
    );
  }
}
