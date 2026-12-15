import 'dart:js_interop';
import 'dart:js_interop_unsafe';

@JS('window.open')
external JSAny? _windowOpen(String url, String target, String features);

@JS('document.createElement')
external JSObject _createElement(String tag);

@JS('document.body')
external JSObject get _documentBody;

bool openUrlInNewTabImpl(String url) {
  try {
    final win = _windowOpen(url, '_blank', 'noopener,noreferrer');
    if (win != null) return true;
  } catch (_) {}
  try {
    final a = _createElement('a');
    a.setProperty('href'.toJS, url.toJS);
    a.setProperty('target'.toJS, '_blank'.toJS);
    a.setProperty('rel'.toJS, 'noopener noreferrer'.toJS);
    _documentBody.callMethod('appendChild'.toJS, a);
    a.callMethod('click'.toJS);
    a.callMethod('remove'.toJS);
    return true;
  } catch (_) {
    return false;
  }
}
