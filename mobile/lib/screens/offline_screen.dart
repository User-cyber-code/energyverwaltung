import 'package:flutter/material.dart';

import '../config/app_config.dart';

/// Shown instead of the portal when the device has no connection or the
/// server cannot be reached.
class OfflineScreen extends StatelessWidget {
  const OfflineScreen({super.key, required this.onRetry});

  /// Reloads the portal.
  final VoidCallback onRetry;

  /// Builds the full-screen "no connection" message with a retry button.
  @override
  Widget build(BuildContext context) {
    return ColoredBox(
      color: const Color(AppConfig.brandColor),
      child: Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.wifi_off_rounded, size: 56, color: Colors.white70),
              const SizedBox(height: 18),
              const Text(
                'Keine Internetverbindung',
                style: TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.w600),
              ),
              const SizedBox(height: 8),
              const Text(
                'Das Energieportal benötigt eine Verbindung, damit Ihre Daten aktuell sind.',
                textAlign: TextAlign.center,
                style: TextStyle(color: Color(0xFFB9C7E6)),
              ),
              const SizedBox(height: 24),
              FilledButton.icon(
                onPressed: onRetry,
                icon: const Icon(Icons.refresh),
                label: const Text('Erneut versuchen'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
