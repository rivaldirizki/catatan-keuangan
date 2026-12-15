import 'dart:js_interop';

@JS('window.open')
external void _windowOpen(String url, String target);

void openUrlInNewTabImpl(String url) {
  _windowOpen(url, '_blank');
}
