/// Utility helpers to guarantee all dates and times follow
/// Western Indonesian Time (WIB / UTC+7), independent of server or device timezone.
class WibDateUtils {
  static DateTime nowWib() {
    return DateTime.now().toUtc().add(const Duration(hours: 7));
  }

  static String formatDate(DateTime dt) {
    final y = dt.year.toString().padLeft(4, '0');
    final m = dt.month.toString().padLeft(2, '0');
    final d = dt.day.toString().padLeft(2, '0');
    return '$y-$m-$d';
  }

  static String todayDateString() => formatDate(nowWib());

  /// Extracts 'YYYY-MM-DD' in WIB from either a plain date string ('2026-12-03'),
  /// MySQL timestamp ('2026-12-03 20:30:00'), or UTC ISO string ('2026-12-02T17:00:00.000Z').
  static String extractDate(dynamic raw) {
    if (raw == null) return todayDateString();
    final str = raw.toString().trim();
    if (str.isEmpty) return todayDateString();

    if (str.endsWith('Z') || RegExp(r'[+-]\d{2}:?\d{2}$').hasMatch(str)) {
      final parsed = DateTime.tryParse(str);
      if (parsed != null) {
        return formatDate(parsed.toUtc().add(const Duration(hours: 7)));
      }
    }
    return str.split('T').first.split(' ').first;
  }

  /// Formats a timestamp string into 'HH:mm WIB', converting UTC strings to UTC+7.
  static String? formatWibTime(String? raw) {
    if (raw == null || raw.trim().isEmpty) return null;
    final str = raw.trim();

    DateTime? wibDt;
    if (str.endsWith('Z') || RegExp(r'[+-]\d{2}:?\d{2}$').hasMatch(str)) {
      final parsed = DateTime.tryParse(str);
      if (parsed != null) {
        wibDt = parsed.toUtc().add(const Duration(hours: 7));
      }
    } else {
      // Naive datetime from MySQL session (+07:00) e.g. '2026-12-03 20:30:00'
      final parsed = DateTime.tryParse(str.replaceFirst(' ', 'T'));
      if (parsed != null) {
        wibDt = parsed;
      }
    }

    if (wibDt == null) return null;
    final hh = wibDt.hour.toString().padLeft(2, '0');
    final mm = wibDt.minute.toString().padLeft(2, '0');
    return '$hh:$mm WIB';
  }
}
