import 'dart:async';

import 'package:app_links/app_links.dart';

/// Delivers app links (Android App Links / iOS Universal Links) such as
/// https://<portal>/invite/<token> – both the link that started the app and
/// links tapped while it is running.
class DeepLinkService {
  DeepLinkService({AppLinks? appLinks}) : _appLinks = appLinks ?? AppLinks();

  final AppLinks _appLinks;
  StreamSubscription<Uri>? _subscription;

  /// Calls [onLink] for every incoming link until [dispose] is called.
  void listen(void Function(Uri link) onLink) {
    _subscription = _appLinks.uriLinkStream.listen(onLink);
  }

  /// Stops listening.
  void dispose() => _subscription?.cancel();
}
