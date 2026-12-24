import 'dart:collection';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_inappwebview/flutter_inappwebview.dart';
import 'package:url_launcher/url_launcher.dart';

import '../config/app_config.dart';
import '../services/deep_link_service.dart';
import '../services/link_policy.dart';
import 'offline_screen.dart';

/// The portal in a native WebView. The web UI is reused 1:1; the app adds
/// back-button handling, invitation links, external links, downloads and an
/// offline screen.
class PortalScreen extends StatefulWidget {
  const PortalScreen({super.key});

  /// Creates the mutable state holding the WebView controller.
  @override
  State<PortalScreen> createState() => _PortalScreenState();
}

class _PortalScreenState extends State<PortalScreen> {
  final _links = LinkPolicy(AppConfig.portalUrl);
  final _deepLinks = DeepLinkService();
  InAppWebViewController? _webView;
  bool _offline = false;
  double _progress = 0;

  /// Marks the page as running inside the app (hides the web "install app" button).
  static final _nativeMarker = UserScript(
    source: "document.documentElement.classList.add('in-native-app');",
    injectionTime: UserScriptInjectionTime.AT_DOCUMENT_START,
  );

  /// Starts listening for invitation links as soon as the screen exists.
  @override
  void initState() {
    super.initState();
    _deepLinks.listen(_openIncomingLink);
  }

  /// Stops the link listener when the screen is closed.
  @override
  void dispose() {
    _deepLinks.dispose();
    super.dispose();
  }

  /// Opens an invitation (or any portal) link that was tapped outside the app.
  void _openIncomingLink(Uri link) {
    final page = _links.portalPageFor(link);
    if (page != null) _webView?.loadUrl(urlRequest: URLRequest(url: WebUri.uri(page)));
  }

  /// Portal pages stay in the WebView; everything else goes to the system.
  Future<NavigationActionPolicy> _onNavigate(InAppWebViewController controller, NavigationAction action) async {
    final uri = action.request.url;
    if (uri == null) return NavigationActionPolicy.ALLOW;
    switch (_links.classify(uri)) {
      case LinkTarget.inApp:
        return NavigationActionPolicy.ALLOW;
      case LinkTarget.external:
        await launchUrl(uri, mode: LaunchMode.externalApplication);
        return NavigationActionPolicy.CANCEL;
      case LinkTarget.blocked:
        return NavigationActionPolicy.CANCEL;
    }
  }

  /// Files the portal offers for download (PDF, CSV) open in the system viewer.
  void _onDownload(InAppWebViewController controller, DownloadStartRequest request) {
    launchUrl(request.url, mode: LaunchMode.externalApplication);
  }

  /// Switches to the offline screen when the page itself (not an image) fails.
  void _onError(InAppWebViewController controller, WebResourceRequest request, WebResourceError error) {
    if (request.isForMainFrame ?? true) setState(() => _offline = true);
  }

  /// Reloads after the connection is back.
  void _retry() {
    setState(() => _offline = false);
    _webView?.reload();
  }

  /// Android back button: go back inside the portal before leaving the app.
  Future<void> _onBack(bool didPop, Object? result) async {
    if (didPop) return;
    final controller = _webView;
    if (controller != null && await controller.canGoBack()) {
      await controller.goBack();
    } else {
      await SystemNavigator.pop();
    }
  }

  /// Builds the WebView with progress bar and offline overlay.
  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: _onBack,
      child: Scaffold(
        backgroundColor: Colors.white,
        body: SafeArea(
          child: Stack(
            children: [
              InAppWebView(
                initialUrlRequest: URLRequest(url: WebUri.uri(AppConfig.portalUrl)),
                initialUserScripts: UnmodifiableListView([_nativeMarker]),
                initialSettings: InAppWebViewSettings(
                  applicationNameForUserAgent: AppConfig.userAgentSuffix,
                  useShouldOverrideUrlLoading: true,
                  supportZoom: false,
                  allowsInlineMediaPlayback: true,
                  allowsBackForwardNavigationGestures: true,
                  thirdPartyCookiesEnabled: false,
                ),
                onWebViewCreated: (controller) => _webView = controller,
                shouldOverrideUrlLoading: _onNavigate,
                onDownloadStartRequest: _onDownload,
                onReceivedError: _onError,
                onProgressChanged: (_, progress) => setState(() => _progress = progress / 100),
              ),
              if (_progress < 1) LinearProgressIndicator(value: _progress, minHeight: 2),
              if (_offline) Positioned.fill(child: OfflineScreen(onRetry: _retry)),
            ],
          ),
        ),
      ),
    );
  }
}
