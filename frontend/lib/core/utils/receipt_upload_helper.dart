import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../../providers/auth_provider.dart';
import '../constants/api_constants.dart';

class PickedReceipt {
  final XFile xFile;
  final Uint8List bytes;
  final String filename;

  const PickedReceipt({
    required this.xFile,
    required this.bytes,
    required this.filename,
  });
}

class ReceiptUploadHelper {
  static final ImagePicker _picker = ImagePicker();

  /// Picks and compresses a receipt image (max 1024x1024, quality 55)
  /// so file size stays lightweight (~50-150 KB) on both APK & Web.
  static Future<PickedReceipt?> pickAndCompress(ImageSource source) async {
    final XFile? file = await _picker.pickImage(
      source: source,
      maxWidth: 1024,
      maxHeight: 1024,
      imageQuality: 55,
    );
    if (file == null) return null;
    final bytes = await file.readAsBytes();
    final name = file.name.isNotEmpty
        ? file.name
        : 'receipt_${DateTime.now().millisecondsSinceEpoch}.jpg';
    return PickedReceipt(xFile: file, bytes: bytes, filename: name);
  }

  /// Shows a bottom sheet to choose Camera or Gallery and returns compressed image.
  static Future<PickedReceipt?> showPickerSheet(BuildContext context) async {
    ImageSource? selectedSource;
    if (kIsWeb) {
      selectedSource = ImageSource.gallery;
    } else {
      selectedSource = await showModalBottomSheet<ImageSource>(
        context: context,
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
        ),
        builder: (ctx) => SafeArea(
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 12),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Text(
                  'Pilih Bukti Foto',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 12),
                ListTile(
                  leading: const Icon(Icons.camera_alt_rounded, color: Color(0xFF0D9488)),
                  title: const Text('Ambil Foto dari Kamera'),
                  onTap: () => Navigator.pop(ctx, ImageSource.camera),
                ),
                ListTile(
                  leading: const Icon(Icons.photo_library_rounded, color: Color(0xFF0F172A)),
                  title: const Text('Pilih dari Galeri'),
                  onTap: () => Navigator.pop(ctx, ImageSource.gallery),
                ),
              ],
            ),
          ),
        ),
      );
    }
    if (selectedSource == null) return null;
    return await pickAndCompress(selectedSource);
  }

  /// Uploads compressed receipt bytes to backend `/uploads/receipt`
  static Future<String> upload(AuthProvider auth, PickedReceipt receipt) async {
    final res = await auth.apiClient.postMultipart(
      ApiConstants.uploadReceipt,
      kIsWeb ? null : File(receipt.xFile.path),
      bytes: receipt.bytes,
      filename: receipt.filename,
    );
    return res['receipt_url'] as String;
  }

  /// Builds full URL for a stored receipt path like `/uploads/receipts/...`
  static String fullReceiptUrl(String receiptUrl) {
    if (receiptUrl.startsWith('http://') || receiptUrl.startsWith('https://')) {
      return receiptUrl;
    }
    final root = ApiConstants.baseUrl.replaceAll('/api/v1', '');
    return '$root$receiptUrl';
  }

  static void showReceiptZoomDialog(BuildContext context, String receiptUrl) {
    final url = fullReceiptUrl(receiptUrl);
    showDialog(
      context: context,
      builder: (ctx) => Dialog(
        backgroundColor: Colors.black,
        insetPadding: const EdgeInsets.all(16),
        child: Stack(
          children: [
            InteractiveViewer(
              minScale: 0.5,
              maxScale: 4.0,
              child: Center(
                child: Image.network(
                  url,
                  fit: BoxFit.contain,
                  loadingBuilder: (_, child, progress) {
                    if (progress == null) return child;
                    return const Center(
                      child: CircularProgressIndicator(color: Colors.white),
                    );
                  },
                  errorBuilder: (_, __, ___) => const Padding(
                    padding: EdgeInsets.all(24),
                    child: Text(
                      'Gagal memuat foto bukti',
                      style: TextStyle(color: Colors.white),
                    ),
                  ),
                ),
              ),
            ),
            Positioned(
              top: 8,
              right: 8,
              child: IconButton(
                onPressed: () => Navigator.pop(ctx),
                icon: const Icon(Icons.close, color: Colors.white, size: 28),
                style: IconButton.styleFrom(backgroundColor: Colors.black54),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
