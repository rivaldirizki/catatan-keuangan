import 'web_open_helper_stub.dart'
    if (dart.library.js_interop) 'web_open_helper_web.dart';

bool openUrlInNewTab(String url) => openUrlInNewTabImpl(url);
