/// Decides where a link opens: inside the app (portal pages) or outside
/// (e-mail, phone, stores, foreign websites). Pure Dart, so it is unit-tested.
enum LinkTarget { inApp, external, blocked }

class LinkPolicy {
  LinkPolicy(this.portal);

  /// The configured portal address; only its origin counts as "inside".
  final Uri portal;

  static const _externalSchemes = {'mailto', 'tel', 'sms', 'market', 'itms-apps'};

  /// Classifies [uri] for navigation.
  LinkTarget classify(Uri uri) {
    if (uri.scheme == 'about' || uri.scheme == 'data' || uri.scheme == 'blob') return LinkTarget.inApp;
    if (_externalSchemes.contains(uri.scheme)) return LinkTarget.external;
    if (uri.scheme != 'http' && uri.scheme != 'https') return LinkTarget.blocked;
    return isPortal(uri) ? LinkTarget.inApp : LinkTarget.external;
  }

  /// True when [uri] belongs to the portal (same scheme, host and port).
  bool isPortal(Uri uri) =>
      uri.scheme == portal.scheme && uri.host == portal.host && uri.port == portal.port;

  /// Maps an incoming app link (e.g. from the invitation e-mail) onto the
  /// portal; returns null for links of other domains.
  Uri? portalPageFor(Uri incoming) {
    if (incoming.host != portal.host) return null;
    return portal.replace(path: incoming.path, query: incoming.hasQuery ? incoming.query : null);
  }
}
